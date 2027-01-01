import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANSWER_DEADLINE_MS, TRANSFER_DEADLINE_MS } from "../src/document-address.js";
import { DocumentEditor } from "../src/document-editor.js";
import { InMemoryHost, type DocumentRequest } from "./in-memory-host.js";
import { inMemoryPdfSdk } from "./in-memory-pdf-sdk.js";
import { ManualDeadlines } from "./manual-deadlines.js";

const LEASE = "/api/documents/lease";
const OFFER = "/api/documents/offer";

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  document.body.replaceChildren();
});

/** The editor on a page: what a viewer sees of it and does to it. */
function page(host: InMemoryHost) {
  const vendor = inMemoryPdfSdk();
  const clock = new ManualDeadlines();
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  const button = (name: string) =>
    [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === name);
  return {
    vendor,
    clock,
    downloads: vendor.downloads,
    /** Draw the page with this address, as its query or its data would name it. */
    show: (url: string | undefined, licenseKey = "00") =>
      root!.render(
        <DocumentEditor url={url} licenseKey={licenseKey} host={host} sdk={vendor.sdk} deadline={clock.deadline} />,
      ),
    /** Leave the page. */
    close: () => root!.unmount(),
    licensedTo: () => container.querySelector('[aria-label="Licensed to"]')?.getAttribute("data-key"),
    text: () => container.textContent,
    /** The pages of the open document; none while no document is. */
    pages: () => container.querySelector('[aria-label="Pages"]')?.textContent,
    offers: (name: string) => button(name) !== undefined,
    canSave: () => button("Save")?.disabled === false,
    press: async (name: string) => {
      await vi.waitFor(() => expect(button(name)?.disabled, `${name} can be pressed`).toBe(false));
      button(name)!.click();
    },
    /** One edit. */
    type: async (added: string) => {
      const before = container.querySelector('[aria-label="Pages"]')?.textContent;
      const field = container.querySelector<HTMLInputElement>('[aria-label="Type on the page"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, added);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(container.querySelector('[aria-label="Pages"]')?.textContent).toBe(before + added));
    },
  };
}

async function opened(url = LEASE) {
  const host = new InMemoryHost();
  host.put(LEASE, "%PDF-lease");
  host.put(OFFER, "%PDF-offer");
  const editor = page(host);
  editor.show(url);
  await vi.waitFor(() => expect(editor.pages()).toBe(host.documents.get(url)!.content));
  return { host, editor };
}

/** Holds back the requests it is given, each until it is let go. */
function gate() {
  let open!: () => void;
  const opening = new Promise<void>((resolve) => (open = resolve));
  return { opening, open };
}

const unreachable = () => Promise.reject(new TypeError("Failed to fetch"));
const never = () => new Promise<Response>(() => undefined);
/** Lets every continuation of what has already settled run. */
const quiet = () => new Promise((resolve) => setTimeout(resolve, 0));
const conditions = (host: InMemoryHost) => host.sent("PUT").map(({ ifMatch, body }) => [ifMatch, body]);
const saved = (editor: ReturnType<typeof page>, host: InMemoryHost) =>
  vi.waitFor(() => expect([editor.canSave(), host.asksBeforeLeaving]).toEqual([false, false]));

describe("saving", () => {
  it("stores the edits under the entity-tag the document was loaded with, and the next ones under the one it answered", async () => {
    const { host, editor } = await opened();
    expect([editor.canSave(), host.asksBeforeLeaving]).toEqual([false, false]);
    await editor.type(" one");
    expect(host.asksBeforeLeaving).toBe(true);
    await editor.press("Save");
    await saved(editor, host);
    await editor.type(" two");
    await editor.press("Save");
    await saved(editor, host);
    expect(conditions(host)).toEqual([
      ['"1"', "%PDF-lease one"],
      ['"3"', "%PDF-lease one two"],
    ]);
    expect(host.changed).toEqual([LEASE, LEASE]);
  });

  it("is not one a redirect answers, whatever it leads to", async () => {
    const { host, editor } = await opened();
    host.put("/login", "sign in");
    host.network = async (request, forward) =>
      request.method === "PUT" ? new Response(null, { status: 303, headers: { location: "/login" } }) : forward(request);
    await editor.type(" mine");
    await editor.press("Save");
    await vi.waitFor(() => expect(editor.offers("Retry")).toBe(true));
    expect([host.asksBeforeLeaving, editor.pages(), host.changed]).toEqual([true, "%PDF-lease mine", []]);
  });

  it("runs one save at a time, and keeps an edit made meanwhile for the next", async () => {
    const { host, editor } = await opened();
    const { opening, open } = gate();
    host.network = async (request, forward) => {
      const answer = await forward(request);
      if (request.method === "PUT") await opening;
      return answer;
    };
    await editor.type(" one");
    await editor.press("Save");
    await vi.waitFor(() => expect(host.sent("PUT")).toHaveLength(1));
    await editor.type(" two");
    expect(editor.canSave()).toBe(false);
    open();
    await editor.press("Save");
    await saved(editor, host);
    expect(conditions(host)).toEqual([
      ['"1"', "%PDF-lease one"],
      ['"3"', "%PDF-lease one two"],
    ]);
  });

  it("keeps an edit made while the bytes were being prepared unsaved", async () => {
    const { host, editor } = await opened();
    const { opening, open } = gate();
    editor.vendor.preparation = () => opening;
    await editor.type(" one");
    await editor.press("Save");
    await editor.type(" two");
    open();
    await editor.press("Save");
    await saved(editor, host);
    expect(conditions(host)).toEqual([
      ['"1"', "%PDF-lease one"],
      ['"3"', "%PDF-lease one two"],
    ]);
  });

  it("keeps the edits and the bar when the bytes cannot be prepared", async () => {
    const { host, editor } = await opened();
    editor.vendor.preparation = () => Promise.reject(new Error("The document is damaged"));
    await editor.type(" mine");
    await editor.press("Save");
    await vi.waitFor(() => expect(editor.text()).toContain("The document could not be savedRetry"));
    expect([editor.canSave(), host.asksBeforeLeaving, editor.pages(), host.sent("PUT")]).toEqual([true, true, "%PDF-lease mine", []]);
    editor.vendor.preparation = async () => undefined;
    await editor.press("Retry");
    await saved(editor, host);
    expect(conditions(host)).toEqual([['"1"', "%PDF-lease mine"]]);
  });

  it("says nothing of a save answered after the page was left", async () => {
    const { host, editor } = await opened();
    const { opening, open } = gate();
    const answers: Promise<Response>[] = [];
    host.network = (request, forward) => {
      if (request.method !== "PUT") return forward(request);
      answers.push(opening.then(() => forward(request)));
      return answers[0]!;
    };
    await editor.type(" mine");
    host.put(LEASE, "%PDF-lease theirs");
    await editor.press("Save");
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    editor.close();
    open();
    expect((await answers[0]!).status).toBe(412);
    await quiet();
    expect(host.toasts).toEqual([]);
  });

  it("announces the change under the address's path, without its query", async () => {
    const host = new InMemoryHost();
    host.put(LEASE, "%PDF-lease");
    const editor = page(host);
    editor.show(`${LEASE}?version=2`);
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-lease"));
    await editor.type(" mine");
    await editor.press("Save");
    await saved(editor, host);
    expect(host.changed).toEqual([LEASE]);
  });

  it("gives up on a request that is never answered, keeping the edits within reach", async () => {
    const host = new InMemoryHost();
    host.put(LEASE, "%PDF-lease");
    const online = host.network;
    host.network = never;
    const editor = page(host);
    editor.show(LEASE);
    await vi.waitFor(() => expect(host.sent("GET")).toHaveLength(1));
    editor.clock.pass(ANSWER_DEADLINE_MS);
    await vi.waitFor(() => expect(editor.text()).toBe("The document could not be loadedRetry"));
    host.network = online;
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-lease"));
    // Once answered, only the transfer's deadline holds the body.
    const { signal } = host.sent("GET").at(-1)!;
    editor.clock.pass(ANSWER_DEADLINE_MS);
    expect(signal?.aborted).toBe(false);
    editor.clock.pass(TRANSFER_DEADLINE_MS);
    expect(signal?.aborted).toBe(true);

    host.network = never;
    await editor.type(" mine");
    await editor.press("Save");
    await vi.waitFor(() => expect(host.sent("PUT")).toHaveLength(1));
    await editor.press("Download my version");
    await vi.waitFor(() => expect(editor.downloads).toEqual(["%PDF-lease mine"]));
    editor.clock.pass(TRANSFER_DEADLINE_MS);
    await vi.waitFor(() => expect(editor.text()).toContain("The document could not be savedRetry"));

    await editor.press("Retry");
    await vi.waitFor(() => expect(host.sent("GET")).toHaveLength(3));
    editor.clock.pass(ANSWER_DEADLINE_MS);
    await vi.waitFor(() => expect(editor.offers("Retry")).toBe(true));
    host.network = online;
    await editor.press("Retry");
    await saved(editor, host);
  });

  it("says a document someone else saved is theirs, keeping the edits until it is reloaded", async () => {
    const { host, editor } = await opened();
    await editor.type(" mine");
    host.put(LEASE, "%PDF-lease theirs");
    await editor.press("Save");
    await vi.waitFor(() => expect(host.toasts.map(({ tone }) => tone)).toEqual(["danger"]));
    await vi.waitFor(() => expect(editor.offers("Reload")).toBe(true));
    expect([editor.canSave(), host.asksBeforeLeaving, editor.pages()]).toEqual([false, true, "%PDF-lease mine"]);
    await editor.press("Download my version");
    await vi.waitFor(() => expect(editor.downloads).toEqual(["%PDF-lease mine"]));
    await editor.press("Reload");
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-lease theirs"));
    expect(host.asksBeforeLeaving).toBe(false);
  });

  it.each([
    ["no answer", unreachable, "The document could not be saved"],
    ["a 4xx", async () => new Response(null, { status: 403 }), "The document could not be saved (403)"],
    ["a 5xx", async () => new Response(null, { status: 500 }), "The document could not be saved (500)"],
    ["a success naming no entity-tag", async () => new Response(null, { status: 200 }), "The document could not be saved (200)"],
  ])("keeps the edits through %s, offering a retry and a download", async (_name, answer, text) => {
    const { host, editor } = await opened();
    host.network = (request, forward) => (request.method === "PUT" ? answer() : forward(request));
    await editor.type(" mine");
    await editor.press("Save");
    await vi.waitFor(() => expect(editor.text()).toContain(text + "Retry"));
    expect([editor.offers("Download my version"), editor.pages(), host.asksBeforeLeaving, host.toasts]).toEqual([true, "%PDF-lease mine", true, []]);
  });
});

describe("a save after one that failed", () => {
  /** Opens the lease, edits it and fails its save the way the network is told to. */
  async function failed(network: InMemoryHost["network"]) {
    const { host, editor } = await opened();
    await editor.type(" one");
    host.network = network;
    await editor.press("Save");
    await vi.waitFor(() => expect(editor.offers("Retry")).toBe(true));
    host.network = (request, forward) => forward(request);
    return { host, editor };
  }
  const putFails = (status: number): InMemoryHost["network"] => async (request, forward) =>
    request.method === "PUT" ? new Response(null, { status }) : forward(request);

  it("repeats one that landed with its answer lost, then stores the edits made since", async () => {
    const { host, editor } = await failed(async (request, forward) => {
      await forward(request);
      return unreachable();
    });
    await editor.type(" two");
    host.network = unreachable;
    await editor.press("Retry");
    await vi.waitFor(() => expect(host.sent("GET")).toHaveLength(2));
    host.network = async () => new Response(null, { status: 401 });
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.text()).toContain("The document could not be saved (401)"));
    host.network = (request, forward) => forward(request);
    await editor.press("Retry");
    await saved(editor, host);
    expect(conditions(host)).toEqual([
      ['"1"', "%PDF-lease one"],
      ['"1"', "%PDF-lease one"],
      ['"3"', "%PDF-lease one two"],
    ]);
    expect(host.toasts).toEqual([]);
    expect(host.sent("GET").map(({ cache }) => cache)).toEqual(host.sent("GET").map(() => "no-store"));
  });

  it.each([
    ["no answer", unreachable],
    ["a 503", async () => new Response(null, { status: 503 })],
  ])("repeats one that landed again when its repeat got %s", async (_name, lost) => {
    const landsUnheard: InMemoryHost["network"] = async (request, forward) => {
      const answer = await forward(request);
      return request.method === "PUT" ? lost() : answer;
    };
    const { host, editor } = await failed(landsUnheard);
    await editor.type(" two");
    host.network = landsUnheard;
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.offers("Reload")).toBe(true));
    host.network = (request, forward) => forward(request);
    await editor.press("Retry");
    await saved(editor, host);
    expect([host.toasts, host.documents.get(LEASE)!.content]).toEqual([[], "%PDF-lease one two"]);
    // The address is the one edited again: a later failure offers no reload.
    await editor.type(" three");
    host.network = putFails(500);
    await editor.press("Save");
    await vi.waitFor(() => expect(editor.offers("Retry")).toBe(true));
    expect(editor.offers("Reload")).toBe(false);
  });

  it("keeps offering a reload when the bytes of the next try cannot be prepared", async () => {
    const { host, editor } = await failed(async (request, forward) => {
      await forward(request);
      return unreachable();
    });
    host.network = putFails(403);
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.offers("Reload")).toBe(true));
    editor.vendor.preparation = () => Promise.reject(new Error("The document is damaged"));
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.text()).toContain("The document could not be savedRetry"));
    expect(editor.offers("Reload")).toBe(true);
  });

  it("offers no reload once the repeat was stored, though the later edits cannot be prepared", async () => {
    const landsUnheard: InMemoryHost["network"] = async (request, forward) => {
      const answer = await forward(request);
      return request.method === "PUT" ? unreachable() : answer;
    };
    const { host, editor } = await failed(landsUnheard);
    await editor.type(" two");
    host.network = landsUnheard;
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.offers("Reload")).toBe(true));
    host.network = (request, forward) => forward(request);
    editor.vendor.preparation = () => Promise.reject(new Error("The document is damaged"));
    await editor.press("Retry");
    await vi.waitFor(() => expect(host.changed).toEqual([LEASE]));
    await vi.waitFor(() => expect(editor.offers("Retry")).toBe(true));
    expect([editor.offers("Reload"), editor.pages()]).toEqual([false, "%PDF-lease one two"]);
  });

  it("sends fresh bytes when nothing had landed", async () => {
    const { host, editor } = await failed(unreachable);
    await editor.type(" two");
    await editor.press("Undo");
    await editor.press("Undo");
    await editor.press("Save");
    await saved(editor, host);
    expect(conditions(host)).toEqual([
      ['"1"', "%PDF-lease one"],
      ['"1"', "%PDF-lease"],
    ]);
  });

  it.each([403, 413, 500])("does not repeat bytes answered %i with nothing stored", async (status) => {
    const { host, editor } = await failed(putFails(status));
    await editor.type(" two");
    await editor.press("Retry");
    await saved(editor, host);
    expect(conditions(host).at(-1)).toEqual(['"1"', "%PDF-lease one two"]);
  });

  it("repeats refused bytes once, then offers a reload and sends the document as it is", async () => {
    const tooLarge: InMemoryHost["network"] = async (request, forward) =>
      request.method === "PUT" && request.body === "%PDF-lease one two" ? new Response(null, { status: 413 }) : forward(request);
    const { host, editor } = await opened();
    await editor.type(" one");
    await editor.type(" two");
    host.network = tooLarge;
    await editor.press("Save");
    await vi.waitFor(() => expect(editor.offers("Retry")).toBe(true));
    expect(editor.offers("Reload")).toBe(false);
    host.put(LEASE, "%PDF-lease theirs");
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.offers("Reload")).toBe(true));
    expect([editor.offers("Retry"), editor.offers("Download my version"), editor.canSave(), host.asksBeforeLeaving, host.toasts]).toEqual([
      true,
      true,
      true,
      true,
      [],
    ]);
    await editor.press("Undo");
    await editor.press("Retry");
    await vi.waitFor(() => expect(host.toasts.map(({ tone }) => tone)).toEqual(["danger"]));
    expect(conditions(host)).toEqual([
      ['"1"', "%PDF-lease one two"],
      ['"1"', "%PDF-lease one two"],
      ['"1"', "%PDF-lease one"],
    ]);
  });

  it("does not go on repeating a save to a route that names no entity-tag", async () => {
    const { host, editor } = await failed(async (request, forward) => {
      const answer = await forward(request);
      return new Response(null, { status: answer.status });
    });
    host.network = async (request, forward) => {
      const answer = await forward(request);
      return request.method === "PUT" ? new Response(null, { status: answer.status }) : answer;
    };
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.offers("Reload")).toBe(true));
    await editor.type(" two");
    await editor.press("Retry");
    await vi.waitFor(() => expect(host.toasts.map(({ tone }) => tone)).toEqual(["danger"]));
    expect(conditions(host).map(([, body]) => body)).toEqual(["%PDF-lease one", "%PDF-lease one", "%PDF-lease one two"]);
  });

  it.each(["the read before it is pending", "its bytes are being prepared"])(
    "sends nothing for a document discarded while %s",
    async (when) => {
      const { host, editor } = await failed(unreachable);
      const { opening, open } = gate();
      let waiting = false;
      const held = () => {
        waiting = true;
        return opening;
      };
      if (when === "its bytes are being prepared") editor.vendor.preparation = held;
      else host.network = (request, forward) => (request.path === LEASE ? held().then(() => forward(request)) : forward(request));
      editor.show(OFFER);
      await editor.press("Retry");
      await vi.waitFor(() => expect(waiting).toBe(true));
      await editor.press("Discard");
      await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-offer"));
      open();
      await quiet();
      expect(host.sent("PUT")).toHaveLength(1);
    },
  );

  it("is a conflict when someone else saved the document meanwhile", async () => {
    const { host, editor } = await failed(putFails(500));
    host.put(LEASE, "%PDF-lease theirs");
    await editor.press("Retry");
    await vi.waitFor(() => expect(host.toasts.map(({ tone }) => tone)).toEqual(["danger"]));
    await vi.waitFor(() => expect(editor.offers("Reload")).toBe(true));
    expect([editor.pages(), host.documents.get(LEASE)!.content]).toEqual(["%PDF-lease one", "%PDF-lease theirs"]);
  });
});

describe("a document that cannot be opened", () => {
  const refuses = (response: () => Promise<Response>): InMemoryHost["network"] => () => response();
  it.each<[string, string | undefined, InMemoryHost["network"] | undefined, string, boolean]>([
    ["no address", undefined, undefined, "No document is chosen", false],
    ["an address holding nothing", "/api/documents/none", undefined, "This document does not exist", false],
    ["an answer with no entity-tag", LEASE, refuses(async () => new Response("%PDF-lease")), "This address cannot save documents", false],
    ["a body that is no PDF", LEASE, refuses(async () => new Response("<html>", { headers: { etag: '"1"' } })), "This file is not a PDF document", false],
    ["another status", LEASE, refuses(async () => new Response(null, { status: 503 })), "The document could not be loaded (503)", true],
    ["no answer", LEASE, refuses(unreachable), "The document could not be loaded", true],
  ])("says so for %s", async (_name, url, network, text, retries) => {
    const host = new InMemoryHost();
    host.put(LEASE, "%PDF-lease");
    const online = host.network;
    host.network = network ?? online;
    const editor = page(host);
    editor.show(url);
    await vi.waitFor(() => expect(editor.text()).toBe(retries ? `${text}Retry` : text));
    if (!retries) return;
    host.network = online;
    await editor.press("Retry");
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-lease"));
  });
});

describe("another address", () => {
  it("is opened at once with nothing unsaved, and saved to under its own entity-tag", async () => {
    const { host, editor } = await opened();
    editor.show(OFFER);
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-offer"));
    await editor.type(" mine");
    await editor.press("Save");
    await saved(editor, host);
    expect(host.sent("PUT").map(({ path, ifMatch }) => [path, ifMatch])).toEqual([[OFFER, '"2"']]);
  });

  it("waits for the edits to be saved to the document they were made in", async () => {
    const { host, editor } = await opened();
    await editor.type(" mine");
    editor.show(OFFER);
    await vi.waitFor(() => expect(editor.text()).toContain("The page now shows another document"));
    expect([editor.pages(), editor.offers("Download my version"), editor.offers("Discard")]).toEqual(["%PDF-lease mine", true, true]);
    await editor.press("Save");
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-offer"));
    expect(host.sent("PUT").map(({ path, ifMatch }) => [path, ifMatch])).toEqual([[LEASE, '"1"']]);
    expect(host.asksBeforeLeaving).toBe(false);
  });

  it("keeps the license key it was opened with until the next is opened", async () => {
    const { editor } = await opened();
    await editor.type(" mine");
    editor.show(LEASE, "11");
    await quiet();
    expect([editor.licensedTo(), editor.pages()]).toEqual(["00", "%PDF-lease mine"]);
    editor.show(OFFER, "11");
    await editor.press("Discard");
    await vi.waitFor(() => expect([editor.pages(), editor.licensedTo()]).toEqual(["%PDF-offer", "11"]));
  });

  it("is opened when the edits are discarded", async () => {
    const { host, editor } = await opened();
    await editor.type(" mine");
    editor.show(OFFER);
    await editor.press("Discard");
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-offer"));
    expect([host.asksBeforeLeaving, host.sent("PUT")]).toEqual([false, []]);
  });

  it("is opened without the edits the viewer chose to leave behind, and holds the next ones", async () => {
    const { host, editor } = await opened();
    await editor.type(" mine");
    host.leave();
    editor.show(OFFER);
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-offer"));
    expect([editor.text().includes("The page now shows another document"), host.sent("PUT")]).toEqual([false, []]);
    await editor.type(" next");
    expect(host.asksBeforeLeaving).toBe(true);
  });

  it("is opened with the page's own address and key when the viewer leaves edits behind after it moved on", async () => {
    const { host, editor } = await opened();
    await editor.type(" mine");
    editor.show(OFFER, "11");
    await vi.waitFor(() => expect(editor.text()).toContain("The page now shows another document"));
    const before = host.requests.length;
    host.leave();
    await vi.waitFor(() => expect([editor.pages(), editor.licensedTo()]).toEqual(["%PDF-offer", "11"]));
    expect(host.requests.slice(before).map(({ path }) => path)).toEqual([OFFER]);
  });

  it("is never replaced by a late answer for the one before", async () => {
    const host = new InMemoryHost();
    host.put(LEASE, "%PDF-lease");
    host.put(OFFER, "%PDF-offer");
    const { opening, open } = gate();
    const late: Promise<Response>[] = [];
    host.network = (request: DocumentRequest, forward) => {
      if (request.path !== LEASE) return forward(request);
      const answer = opening.then(() => forward(request));
      late.push(answer);
      return answer;
    };
    const editor = page(host);
    editor.show(LEASE);
    await vi.waitFor(() => expect(late).toHaveLength(1));
    editor.show(OFFER);
    await vi.waitFor(() => expect(editor.pages()).toBe("%PDF-offer"));
    open();
    await late[0];
    // An edit and its save, made after the late answer arrived, are the offer's.
    await editor.type(" mine");
    await editor.press("Save");
    await saved(editor, host);
    expect([editor.pages(), host.documents.get(OFFER)!.content]).toEqual(["%PDF-offer mine", "%PDF-offer mine"]);
  });
});

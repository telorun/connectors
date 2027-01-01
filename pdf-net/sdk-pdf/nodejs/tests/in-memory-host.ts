import type { Host } from "@telorun/ui-react";

export interface DocumentRequest {
  method: string;
  path: string;
  ifMatch: string | null;
  body: string;
  cache?: RequestCache;
  redirect?: RequestRedirect;
  signal?: AbortSignal | null;
}

export type Forward = (request: DocumentRequest) => Promise<Response>;

/** Where the application is mounted: what `href` puts before an app-relative address. */
const MOUNT = "/desk";

/**
 * A page's host over an API keeping documents as the conditional routes do: a
 * `GET` answers a document with its entity-tag, a `PUT` replaces it while its
 * `If-Match` holds, and one repeating what is stored succeeds without storing.
 */
export class InMemoryHost implements Host {
  readonly location = { path: "/", search: "", hash: "" };
  readonly documents = new Map<string, { content: string; etag: string }>();
  /** Every request the page sent, whatever became of it. */
  readonly requests: DocumentRequest[] = [];
  readonly toasts: { text: string; tone?: string }[] = [];
  readonly changed: string[] = [];
  /** What lies between the page and the API; hands every request on unless replaced. */
  network: (request: DocumentRequest, forward: Forward) => Promise<Response> = (request, forward) => forward(request);
  private readonly holds = new Set<{ discard?: () => void }>();
  private stored = 0;

  /** Whether the page would ask before leaving. */
  get asksBeforeLeaving() {
    return this.holds.size > 0;
  }

  /** The viewer chooses to leave: every hold ends, then what it held is dropped. */
  leave() {
    const left = [...this.holds];
    this.holds.clear();
    for (const { discard } of left) discard?.();
  }

  put(path: string, content: string): string {
    const etag = `"${++this.stored}"`;
    this.documents.set(path, { content, etag });
    return etag;
  }

  sent(method: string) {
    return this.requests.filter((request) => request.method === method);
  }

  href(to: string) {
    return MOUNT + to;
  }
  /** As `fetch` does, rejects with the signal's reason once it aborts, whatever the network still holds. */
  async fetch(input: RequestInfo | URL, init: RequestInit = {}) {
    const address = String(input);
    if (!address.startsWith(`${MOUNT}/`)) throw new Error(`${address} is outside the application`);
    const request: DocumentRequest = {
      method: init.method ?? "GET",
      path: address.slice(MOUNT.length),
      ifMatch: new Headers(init.headers).get("if-match"),
      body: init.body ? new TextDecoder().decode(init.body as Uint8Array) : "",
      cache: init.cache,
      redirect: init.redirect,
      signal: init.signal,
    };
    const signal = init.signal;
    signal?.throwIfAborted();
    this.requests.push(request);
    const answer = this.network(request, (forwarded) => this.answer(forwarded)).then((response) => this.followed(request, response));
    if (!signal) return answer;
    return new Promise<Response>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      answer.then(resolve, reject);
    });
  }

  /** What `fetch` makes of a redirect: a failure where the request refuses one, else the answer it leads to. */
  private followed(request: DocumentRequest, response: Response): Promise<Response> | Response {
    const location = response.status === 303 ? response.headers.get("location") : null;
    if (location === null) return response;
    if (request.redirect === "error") throw new TypeError("Failed to fetch");
    return this.answer({ ...request, method: "GET", path: location });
  }

  private async answer({ method, path, ifMatch, body }: DocumentRequest): Promise<Response> {
    const address = path.split("?")[0]!;
    const document = this.documents.get(address);
    if (method === "GET") {
      return document ? new Response(document.content, { headers: { etag: document.etag } }) : new Response(null, { status: 404 });
    }
    if (ifMatch === null) return new Response(null, { status: 400 });
    if (!document || (document.etag !== ifMatch && document.content !== body)) return new Response(null, { status: 412 });
    const etag = document.etag === ifMatch ? this.put(address, body) : document.etag;
    return new Response(null, { status: 204, headers: { etag } });
  }

  notifyChanged(basePath: string) {
    this.changed.push(basePath);
  }
  onChanged() {
    return () => undefined;
  }
  navigate() {
    throw new Error("The editor navigates nowhere");
  }
  toast(options: { text: string; tone?: "info" | "success" | "warning" | "danger" }) {
    this.toasts.push(options);
    return { dismiss: () => undefined };
  }
  holdUnsaved(discard?: () => void) {
    const hold = { discard };
    this.holds.add(hold);
    return () => {
      this.holds.delete(hold);
    };
  }
}

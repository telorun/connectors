// The document is grown to just within what the route takes, so one edit is too much.
const BOUND = 104_857_600;
const at = address(page).origin + "/api" + address(page).pathname;
await page.evaluate(
  async ([at, size]) => {
    const answer = await fetch(at, { cache: "no-store" });
    const original = new Uint8Array(await answer.arrayBuffer());
    const text = new TextDecoder("latin1").decode(original);
    const table = text.lastIndexOf("\nxref\n") + 1;
    const start = text.lastIndexOf("startxref");
    // A comment ahead of the table moves nothing the table points at.
    const filler = new Uint8Array(size - original.length).fill(0x78);
    const grown = new Blob([
      original.subarray(0, table), "%", filler, "\n",
      original.subarray(table, start), `startxref\n${table + filler.length + 2}\n%%EOF\n`,
    ]);
    const stored = await fetch(at, {
      method: "PUT",
      headers: { "content-type": "application/pdf", "if-match": answer.headers.get("etag") },
      body: grown,
    });
    if (stored.status !== 204) throw new Error(`The grown document was answered ${stored.status}`);
  },
  [at, BOUND - 200],
);
await page.reload();
await opened(page);
const network = await page.context().newCDPSession(page);
const throttle = (uploadThroughput) => network.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput });
// Slowed, the refusal reaches the page before its upload ends, or is lost with it.
await throttle(20_000_000);
await addText(page, "One edit too many");
await save(page);
await button(page, "Retry").waitFor({ timeout: 120_000 });
const refused = (await notice(page).innerText()).split("\n")[0];
await throttle(-1);
while (await button(page, "Undo").isEnabled()) await button(page, "Undo").click();
await save(page);
await saved(page);
return { refused };

const read = async () => Buffer.from(await (await page.request.get(address(page).origin + "/api" + address(page).pathname)).body());
const before = await read();
await opened(page);
await addText(page, "Added after signing");
await save(page);
await saved(page);
const after = await read();
// The signature covers the ranges it names, by the digest it holds: both must still agree.
const [from, length, next, rest] = /\/ByteRange \[(\d+) (\d+) (\d+) (\d+)\]/.exec(after.toString("latin1")).slice(1).map(Number);
const signed = Buffer.concat([after.subarray(from, from + length), after.subarray(next, next + rest)]).toString("base64");
const digest = await page.evaluate(async (content) => {
  const bytes = Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}, signed);
const signature = after.subarray(length + 1, next - 1).toString("latin1").toLowerCase();
return {
  grew: after.length > before.length,
  signedBytesKept: after.subarray(0, before.length).equals(before) && next + rest === before.length,
  signatureHolds: signature.includes(digest),
};

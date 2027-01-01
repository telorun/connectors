// What every journey does to an editor on a page. Written before the journey's own code.
const button = (page, name) => page.getByRole("button", { name, exact: true });
const notice = (page) => page.locator(".sdk-pdf-notice");
const address = (page) => new URL(page.url());
/** The editor has a document open. The SDK is fetched from the vendor first. */
const opened = (page) => button(page, "Add text").waitFor({ timeout: 60_000 });
/** Types a new paragraph onto the page shown, as a user does. */
const addText = async (page, text) => {
  await button(page, "Add text").click();
  const box = await page.locator(".sdk-pdf-viewport").boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6);
  await page.keyboard.type(text);
  await page.locator(".sdk-pdf-save:enabled").waitFor();
};
const save = (page) => page.locator(".sdk-pdf-save:enabled").click();
/** Nothing is unsaved and no save is under way. */
const saved = (page) => page.locator('.sdk-pdf-save:disabled[aria-busy="false"]').waitFor({ timeout: 60_000 });

// A context of its own, since the journey's host keeps no file a page hands over.
const context = await page.context().browser().newContext({ acceptDownloads: true, viewport: { width: 1280, height: 800 } });
try {
  const [mine, theirs] = [await context.newPage(), await context.newPage()];
  for (const tab of [mine, theirs]) await tab.goto(page.url());
  await opened(mine);
  await opened(theirs);
  await addText(theirs, "Written first");
  await save(theirs);
  await saved(theirs);
  await mine.bringToFront();
  await addText(mine, "Written second");
  await save(mine);
  await button(mine, "Reload").waitFor();
  const canSave = await button(mine, "Save").isEnabled();
  const [download] = await Promise.all([mine.waitForEvent("download"), button(mine, "Download my version").click()]);
  const parts = [];
  for await (const part of await download.createReadStream()) parts.push(part);
  await button(mine, "Reload").click();
  await opened(mine);
  return { canSave, downloaded: Buffer.concat(parts).toString("base64") };
} finally {
  await context.close();
}

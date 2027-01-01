async (page) => {
  const broken = [];
  page.on("pageerror", (error) => broken.push(error.message));
  const origin = new URL(page.url()).origin;
  const editor = page.locator(".sdk-pdf");
  /** What the editor says once it settled on something. */
  const says = async (text) => {
    await editor.getByText(text).waitFor();
    return (await editor.innerText()).split("\n")[0];
  };

  await page.goto(`${origin}/review`);
  const unchosen = await says("No document is chosen");
  const sample = Buffer.from(await (await page.request.get(`${origin}/api/documents/sample`)).body());
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Choose file").click()]);
  await chooser.setFiles({ name: "contract.pdf", mimeType: "application/pdf", buffer: sample });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await page.waitForURL(/doc=/);
  const uploaded = await says("The PDF SDK could not be loaded");

  const requested = [];
  const record = (request) => request.url().includes("/api/documents/") && requested.push(new URL(request.url()).pathname);
  page.on("request", record);
  await page.goto(`${origin}/documents/a%20b%2Fc`);
  await says("The document could not be loaded");
  page.off("request", record);
  const box = await editor.boundingBox();
  // The page keeps its own inset below a node that fills it.
  const gap = page.viewportSize().height - Math.round(box.y + box.height);

  await page.goto(`${origin}/documents/none`);
  const missing = await says("This document does not exist");

  await page.route("**/api/documents/sample", (route) => route.fulfill({ status: 503 }));
  await page.goto(`${origin}/documents/sample`);
  const failing = await says("The document could not be loaded");
  await page.unroute("**/api/documents/sample");
  await editor.getByRole("button", { name: "Retry" }).click();
  const retried = await says("The PDF SDK could not be loaded");
  return { unchosen, uploaded, gap, requested, missing, failing, retried, broken };
}

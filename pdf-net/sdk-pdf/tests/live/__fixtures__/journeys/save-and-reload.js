const broken = [];
page.on("pageerror", (error) => broken.push(error.message));
page.on("console", (message) => {
  const { url } = message.location();
  // The browser asks for an icon the application has none of.
  if (message.type() === "error" && url !== `${address(page).origin}/favicon.ico`) broken.push(`${url}: ${message.text()}`);
});
await opened(page);
await addText(page, "Countersigned in the browser");
await save(page);
await saved(page);
await page.reload();
await opened(page);
return { broken };

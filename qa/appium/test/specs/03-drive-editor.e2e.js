const { shown, tap, openSection, goBack } = require("../helpers");

describe("Drive and the editor", () => {
  it("lists templates", async () => {
    await openSection("drive");
    await shown("home-templates-list", 20000);
  });
  it("Start writing opens the picked template in the editor", async () => {
    await tap("home-go-fab");
    await shown("editor-scroll", 20000);
  });
  it("accepts typing on the page", async () => {
    await tap("editor-scroll");
    await driver.pause(800);
    await driver.keys("Testing MEE".split(""));
    await driver.pause(500);
    const src = await driver.getPageSource();
    expect(src).toContain("Testing MEE");
  });
  it("goes back to Drive", async () => {
    if (await driver.isKeyboardShown()) await driver.hideKeyboard().catch(() => {});
    await goBack();
    await shown("home-templates-list");
  });
});

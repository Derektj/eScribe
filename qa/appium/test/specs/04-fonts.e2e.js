const { shown, tap, openSection } = require("../helpers");

describe("Fonts", () => {
  it("opens the font list", async () => {
    await openSection("fonts");
    await shown("fonts-list");
  });
  it("finds a font by name", async () => {
    const box = await shown("fonts-search-input");
    await box.setValue("Bitter");
    await shown("fonts-list");
    await tap("fonts-search-clear");
  });
  it("opens and closes the licence filter", async () => {
    await tap("fonts-filter-button");
    await shown("fonts-filter-sheet");
    await tap("fonts-filter-done");
  });
  it("switches to Page & size and shows the live page", async () => {
    await shown("fonts-tab-switch");
    const page = driver.isAndroid
      ? await $('android=new UiSelector().textContains("Page & size")')
      : await $('-ios predicate string:label CONTAINS "Page & size"');
    await page.click();
    await shown("fonts-live-page");
  });
});

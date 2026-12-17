const { shown, tap, openSection, goBack } = require("../helpers");

describe("Documents", () => {
  it("opens the library", async () => {
    await openSection("documents");
    await shown("documents-search-input");
  });
  it("searches documents", async () => {
    const box = await shown("documents-search-input");
    await box.setValue("Meeting");
    await tap("documents-search-clear");
  });
  it("creates a new document and opens the editor", async () => {
    await tap("documents-quick-new");
    await shown("editor-scroll", 20000);
    await goBack();
    await shown("documents-search-input");
  });
});

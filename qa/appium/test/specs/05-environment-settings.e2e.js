const { shown, tap, openSection } = require("../helpers");

describe("Environment and Settings", () => {
  it("shows the live preview", async () => {
    await openSection("environment");
    await shown("env-preview-stage");
  });
  it("changes line spacing", async () => {
    await tap("env-spacing-plus");
    await tap("env-spacing-minus");
  });
  it("toggles page numbers on and off", async () => {
    await tap("env-page-numbers-toggle");
    await tap("env-page-numbers-toggle");
  });
  it("opens Settings", async () => {
    await openSection("settings");
    await shown("setting-licenses");
  });
});

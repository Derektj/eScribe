const { shown, enterApp } = require("../helpers");

describe("Launch", () => {
  it("shows the start page without crashing", async () => {
    await shown("start-screen", 30000);
    await shown("start-pill-start");
  });
  it("Start opens the app with the MEE logo menu", async () => {
    await enterApp();
  });
});

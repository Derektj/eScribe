// Shared WebdriverIO settings for the MEE Appium suite.
exports.config = {
  runner: "local",
  specs: ["./test/specs/**/*.e2e.js"],
  maxInstances: 1,
  logLevel: "warn",
  waitforTimeout: 15000,
  connectionRetryCount: 2,
  services: [["appium", { command: "appium" }]],
  framework: "mocha",
  mochaOpts: { ui: "bdd", timeout: 120000 },
  reporters: ["spec", ["junit", { outputDir: "./results", outputFileFormat: (o) => `results-${o.cid}.xml` }]],
};

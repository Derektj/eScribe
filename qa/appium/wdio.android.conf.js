// Android: a real phone (USB debugging on) or an emulator.
// APP = path to an installable build, e.g. from `eas build -p android --profile preview` (.apk).
const { config } = require("./wdio.shared.conf");
exports.config = {
  ...config,
  capabilities: [{
    platformName: "Android",
    "appium:automationName": "UiAutomator2",
    "appium:deviceName": process.env.DEVICE || "Android",
    "appium:app": process.env.APP,
    "appium:appWaitActivity": "*",
    "appium:autoGrantPermissions": true,
    "appium:newCommandTimeout": 240,
  }],
};

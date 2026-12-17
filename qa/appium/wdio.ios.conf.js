// iOS: a simulator build (.app) or a signed device build (.ipa), e.g. from `eas build -p ios`.
// For a real iPhone also set UDID and your Apple team id (XCODE_ORG_ID).
const { config } = require("./wdio.shared.conf");
exports.config = {
  ...config,
  capabilities: [{
    platformName: "iOS",
    "appium:automationName": "XCUITest",
    "appium:deviceName": process.env.DEVICE || "iPhone 15",
    "appium:platformVersion": process.env.IOS_VERSION,
    "appium:udid": process.env.UDID,
    "appium:xcodeOrgId": process.env.XCODE_ORG_ID,
    "appium:xcodeSigningId": "Apple Development",
    "appium:app": process.env.APP,
    "appium:autoAcceptAlerts": true,
    "appium:newCommandTimeout": 240,
  }],
};

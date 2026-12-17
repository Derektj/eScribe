// Find elements by the React Native testID the app already sets.
// iOS exposes testID as the accessibility id; Android as the resource-id.
const byId = (id) =>
  driver.isAndroid ? $(`android=new UiSelector().resourceIdMatches(".*${id}$")`) : $(`~${id}`);

async function shown(id, timeout = 15000) {
  const el = await byId(id);
  await el.waitForDisplayed({ timeout });
  return el;
}

async function tap(id) {
  const el = await shown(id);
  await el.click();
  return el;
}

// From the start page into the app. The test device needs a version (licence) already set up.
async function enterApp() {
  await shown("start-screen", 30000);
  await tap("start-pill-start");
  await shown("nav-logo", 20000);
}

// Open a section through the MEE logo menu: documents, environment, fonts, cover-options, drive, settings.
async function openSection(name) {
  const tab = await byId(`tab-${name}`);
  if (!(await tab.isDisplayed().catch(() => false))) await tap("nav-logo");
  await tap(`tab-${name}`);
}

async function goBack() {
  if (driver.isAndroid) await driver.back();
  else await driver.execute("mobile: swipe", { direction: "right" });
}

module.exports = { byId, shown, tap, enterApp, openSection, goBack };

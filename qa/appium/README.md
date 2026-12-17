# MEE Appium tests (Android and iOS)

Five suites, 17 tests, written against the `testID`s already in the app:
launch, documents, Drive + editor (create and type), fonts, environment + settings.

## Run

1. Make an installable build (Expo Go can't be driven by Appium):
   `eas build -p android --profile preview` (gives an .apk) or `eas build -p ios --profile development`.
2. Install tools once: `npm install` then `npm run drivers`.
3. Android (phone with USB debugging, or an emulator):
   `APP=/path/to/mee.apk npm run test:android`
4. iOS simulator: `APP=/path/to/MEE.app npm run test:ios`
   (real iPhone: also set `UDID` and `XCODE_ORG_ID`).

The device needs a version picked once so Start goes straight into the app.
Results print in the terminal and are saved as JUnit XML in `results/`; send that folder over for the test report.
On Windows PowerShell use `$env:APP="C:\path\mee.apk"; npm run test:android`.

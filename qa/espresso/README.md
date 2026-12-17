# MEE Espresso tests (Android UI)

Six Espresso tests for the Android build: start page, Documents (search, new document),
Drive (Start writing opens the editor), Fonts (search, licence filter), Environment controls, Settings.

## Run

1. Make the native Android project: `cd frontend && npx expo prebuild -p android`
2. Copy `app/src/androidTest/...` from this folder into `frontend/android/app/src/androidTest/`.
3. Add to `frontend/android/app/build.gradle`:
   ```
   android { defaultConfig { testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner" } }
   dependencies {
     androidTestImplementation "androidx.test.ext:junit:1.2.1"
     androidTestImplementation "androidx.test:rules:1.6.1"
     androidTestImplementation "androidx.test.espresso:espresso-core:3.6.1"
   }
   ```
4. With a phone (USB debugging) or emulator connected, start Metro (`npx expo start`), then:
   `cd android && ./gradlew connectedDebugAndroidTest` (Windows: `gradlew.bat connectedDebugAndroidTest`)

The report is written to `android/app/build/reports/androidTests/connected/index.html`; send it over for the test report.

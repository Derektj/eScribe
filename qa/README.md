# MEE QA

| Folder | Tool | What it covers | Status |
|---|---|---|---|
| `postman/` | Postman + Newman | 27 API requests, 79 checks: health, templates, fonts, papers, documents, trials | Run 17 Dec: new 79/79 pass; old 76/79 (no paper artwork API) |
| `jira/` | Jira | The 22 bugs fixed in the redesign, as a CSV for Jira's importer | Ready to import |
| `appium/` | Appium + WebdriverIO | 17 end-to-end tests on Android and iOS | Ready to run on devices |
| `espresso/` | Espresso | 6 Android UI tests | Ready to run on Android |

Run the API tests: start the backend, then `npx newman run postman/MEE-API.postman_collection.json --env-var baseUrl=http://localhost:8001`.
In Postman: Import > the collection file, set `baseUrl`, then Run collection.

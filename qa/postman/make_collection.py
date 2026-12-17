import json, uuid
def req(name, method, path, tests, body=None, pre=None):
    r = {"name": name, "request": {"method": method, "header": [{"key": "Content-Type", "value": "application/json"}],
         "url": {"raw": "{{baseUrl}}" + path, "host": ["{{baseUrl}}"], "path": [p for p in path.split("?")[0].split("/") if p],
                 **({"query": [{"key": kv.split("=")[0], "value": kv.split("=")[1]} for kv in path.split("?")[1].split("&")]} if "?" in path else {})}},
         "event": [{"listen": "test", "script": {"type": "text/javascript", "exec": tests.strip().split("\n")}}]}
    if body is not None:
        r["request"]["body"] = {"mode": "raw", "raw": json.dumps(body), "options": {"raw": {"language": "json"}}}
    if pre:
        r["event"].append({"listen": "prerequest", "script": {"type": "text/javascript", "exec": pre.strip().split("\n")}})
    return r
T = lambda code: f'pm.test("Status is {code}", () => pm.response.to.have.status({code}));\npm.test("Responds in under 1.5 s", () => pm.expect(pm.response.responseTime).to.be.below(1500));'
folders = []
folders.append({"name": "01 Health", "item": [
  req("API is up", "GET", "/api/", T(200) + '\npm.test("Status ok", () => pm.expect(pm.response.json().status).to.eql("ok"));')]})
folders.append({"name": "02 Templates", "item": [
  req("List templates", "GET", "/api/templates", T(200) + '''
const d = pm.response.json();
pm.test("Returns templates", () => pm.expect(d.length).to.be.above(0));
pm.test("Each has id, name, category", () => d.forEach(t => { pm.expect(t).to.have.property("id"); pm.expect(t).to.have.property("name"); pm.expect(t).to.have.property("category"); }));
const paper = d.find(t => t.id.startsWith("monogram_") && t.category === "Monogram Papers");
pm.collectionVariables.set("paperId", paper ? paper.id : "monogram_quill");
const plain = d.find(t => t.category !== "Covers" && !t.id.startsWith("monogram_")) || d[0];
pm.collectionVariables.set("templateId", plain.id);'''),
  req("Get one template", "GET", "/api/templates/{{templateId}}", T(200) + '\npm.test("Matches the requested id", () => pm.expect(pm.response.json().id).to.eql(pm.collectionVariables.get("templateId")));\npm.test("Has template HTML", () => pm.expect(JSON.stringify(pm.response.json()).length).to.be.above(200));'),
  req("Template gallery", "GET", "/api/templates/gallery", T(200) + '\npm.test("Returns a list", () => pm.expect(pm.response.json()).to.be.an("array"));'),
  req("All templates in full", "GET", "/api/templates-full", T(200) + '\npm.test("Returns templates", () => pm.expect(pm.response.json().length).to.be.above(0));'),
  req("Unknown template is rejected", "GET", "/api/templates/does-not-exist", T(404)),
]})
folders.append({"name": "03 Fonts", "item": [
  req("List fonts", "GET", "/api/fonts", T(200) + '\nconst d = pm.response.json();\npm.test("All 74 fonts listed", () => pm.expect(d.length).to.eql(74));\npm.test("Each has a licence", () => d.forEach(f => pm.expect(f.license).to.be.a("string")));'),
  req("Filter fonts by licence", "GET", "/api/fonts?license=OFL", T(200) + '\npm.test("Only OFL fonts", () => pm.response.json().forEach(f => pm.expect(f.license).to.eql("OFL")));'),
  req("Font licences", "GET", "/api/fonts/licenses", T(200) + '\npm.test("Licences listed", () => pm.expect(pm.response.json().length).to.be.above(0));'),
  req("Search fonts", "GET", "/api/fonts/search?q=serif", T(200) + '\npm.test("Search returns matches", () => pm.expect(pm.response.json().length).to.be.above(0));'),
]})
folders.append({"name": "04 Papers", "item": [
  req("Paper artwork (SVG)", "GET", "/api/papers/{{paperId}}.svg", T(200) + '\npm.test("Is an SVG image", () => pm.expect(pm.response.headers.get("Content-Type")).to.include("svg"));\npm.test("Has artwork", () => pm.expect(pm.response.text()).to.include("<svg"));'),
]})
folders.append({"name": "05 Documents", "item": [
  req("Create a document", "POST", "/api/documents", T(200) + '''
const d = pm.response.json();
pm.test("Has an id", () => pm.expect(d.id).to.be.a("string"));
pm.test("Keeps title and font", () => { pm.expect(d.title).to.eql("QA test document"); pm.expect(d.font_family).to.eql("Fraunces"); });
pm.collectionVariables.set("docId", d.id);''', {"title": "QA test document", "content_html": "<h1>Hello</h1><p>First line</p>", "content_text": "Hello First line", "font_family": "Fraunces", "font_size": 16}),
  req("Document appears in the library", "GET", "/api/documents", T(200) + '\npm.test("Library contains it", () => pm.expect(pm.response.json().map(x => x.id)).to.include(pm.collectionVariables.get("docId")));'),
  req("Open the document", "GET", "/api/documents/{{docId}}", T(200) + '\npm.test("Content saved", () => pm.expect(pm.response.json().content_html).to.include("First line"));'),
  req("Save changes", "PUT", "/api/documents/{{docId}}", T(200) + '\nconst d = pm.response.json();\npm.test("Title updated", () => pm.expect(d.title).to.eql("QA test document v2"));\npm.test("Font size updated", () => pm.expect(d.font_size).to.eql(18));', {"title": "QA test document v2", "font_size": 18, "content_html": "<p>Edited</p>", "content_text": "Edited"}),
  req("Changes are stored", "GET", "/api/documents/{{docId}}", T(200) + '\npm.test("Edited content returned", () => pm.expect(pm.response.json().content_html).to.include("Edited"));'),
  req("Duplicate the document", "POST", "/api/documents/{{docId}}/duplicate", T(200) + '\nconst d = pm.response.json();\npm.test("Copy has a new id", () => pm.expect(d.id).to.not.eql(pm.collectionVariables.get("docId")));\npm.collectionVariables.set("copyId", d.id);'),
  req("Delete the copy", "DELETE", "/api/documents/{{copyId}}", 'pm.test("Deleted", () => pm.expect(pm.response.code).to.be.oneOf([200, 204]));'),
  req("Delete the document", "DELETE", "/api/documents/{{docId}}", 'pm.test("Deleted", () => pm.expect(pm.response.code).to.be.oneOf([200, 204]));'),
  req("Deleted document is gone", "GET", "/api/documents/{{docId}}", T(404)),
  req("Unknown document is rejected", "GET", "/api/documents/does-not-exist", T(404)),
  req("Bad data is rejected", "POST", "/api/documents", T(422), {"title": "Bad", "font_size": "huge"}),
]})
folders.append({"name": "06 Trials and purchase access", "item": [
  req("Start a free trial", "POST", "/api/trials", T(200) + '\nconst d = pm.response.json();\npm.test("Trial for the right plan", () => pm.expect(d.tier).to.eql("author"));\npm.test("New trial", () => pm.expect(d.already_used).to.eql(false));\npm.test("Lasts 7 days", () => pm.expect((new Date(d.ends_at) - new Date(d.started_at)) / 86400000).to.eql(7));',
      {"device_id": "{{deviceId}}", "tier": "author"}, pre='pm.collectionVariables.set("deviceId", "qa-" + Date.now());'),
  req("Trial can't be started twice", "POST", "/api/trials", T(200) + '\npm.test("Reports trial already used", () => pm.expect(pm.response.json().already_used).to.eql(true));', {"device_id": "{{deviceId}}", "tier": "studio"}),
  req("Read this device's trial", "GET", "/api/trials/mine?device_id={{deviceId}}", T(200) + '\npm.test("Returns the trial", () => pm.expect(pm.response.json().tier).to.eql("author"));'),
  req("Unknown plan is rejected", "POST", "/api/trials", T(400), {"device_id": "qa-bad", "tier": "platinum"}),
  req("Missing device is rejected", "POST", "/api/trials", T(400), {"device_id": " ", "tier": "author"}),
]})
col = {"info": {"_postman_id": str(uuid.uuid4()), "name": "MEE API tests", "description": "API tests for the MEE backend: health, templates, fonts, papers, documents, trials.",
       "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
       "item": folders, "variable": [{"key": "baseUrl", "value": "http://localhost:8001"}]}
json.dump(col, open(__import__("os").path.join(__import__("os").path.dirname(__file__), "MEE-API.postman_collection.json"), "w"), indent=2)
print(sum(len(f["item"]) for f in folders), "requests")

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const app = require("../backend/app");

test("React shell is served for every existing frontend page URL", async t => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const origin = `http://127.0.0.1:${server.address().port}`;
  const pageDirectory = path.join(__dirname, "..", "frontend", "pages");
  const routes = ["/", ...fs.readdirSync(pageDirectory)
    .filter(file => file.endsWith(".html"))
    .map(file => `/pages/${file}`)];

  for (const route of routes) {
    const response = await fetch(`${origin}${route}`);
    assert.equal(response.status, 200, `${route} should be available`);
    const html = await response.text();
    assert.match(html, /id="root"/, `${route} should mount the React app`);
    assert.match(html, /assets\/index-[^"]+\.js/, `${route} should load the React bundle`);
  }
});

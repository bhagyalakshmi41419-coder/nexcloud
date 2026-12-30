import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, app, privacy] = await Promise.all([
  readFile(new URL("../public/index.html", import.meta.url), "utf8"),
  readFile(new URL("../public/app.js", import.meta.url), "utf8"),
  readFile(new URL("../public/privacy.html", import.meta.url), "utf8")
]);

test("account view exposes a clearly labelled account deletion control", () => {
  assert.match(html, /id="delete-account-button"/);
  assert.match(html, /Deleting your account permanently removes/);
});

test("account deletion requires explicit typed confirmation and calls protected API", () => {
  assert.match(app, /window\.prompt\(/);
  assert.match(app, /confirmation !== "DELETE"/);
  assert.match(app, /api\("\/api\/auth\/account", "DELETE"\)/);
});

test("privacy draft is linked from dashboard and clearly marked as a draft", () => {
  assert.match(html, /href="\/privacy\.html"/);
  assert.match(privacy, /draft notice/i);
  assert.match(privacy, /parent or guardian/i);
});

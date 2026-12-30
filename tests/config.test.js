import test from "node:test";
import assert from "node:assert/strict";
import { resolveAppOrigin } from "../src/config.js";

test("uses an explicit HTTPS origin when configured", () => {
  assert.equal(
    resolveAppOrigin({
      APP_ORIGIN: "https://nexcloud.example",
      RENDER_EXTERNAL_URL: "https://nexcloud-preview.onrender.com"
    }),
    "https://nexcloud.example"
  );
});

test("falls back to Render's generated HTTPS URL", () => {
  assert.equal(
    resolveAppOrigin({ RENDER_EXTERNAL_URL: "https://nexcloud-preview.onrender.com" }),
    "https://nexcloud-preview.onrender.com"
  );
});

test("rejects an HTTP production origin", () => {
  assert.throws(
    () => resolveAppOrigin({ APP_ORIGIN: "http://nexcloud.example" }),
    /HTTPS/
  );
});

test("rejects an origin containing a path", () => {
  assert.throws(
    () => resolveAppOrigin({ APP_ORIGIN: "https://nexcloud.example/path" }),
    /exact HTTPS origin/
  );
});

test("rejects a missing production origin", () => {
  assert.throws(() => resolveAppOrigin({}), /required in production/);
});

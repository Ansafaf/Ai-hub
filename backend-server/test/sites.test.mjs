import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../dist/app.js";

test("website redirects resolve only predefined IDs and never forward user input", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/sites/";
  const get = (path) => fetch(base + path, { redirect: "manual" });

  for (const [id, destination] of [
    ["middle-east-eye", "https://www.middleeasteye.net/"],
    ["youtube", "https://www.youtube.com/"],
  ]) {
    for (const query of ["", "?url=https://example.org/&redirect=//example.org"]) {
      const response = await get(id + query);
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), destination);
    }
  }

  for (const id of [
    "",
    "unknown",
    "constructor",
    "__proto__",
    "toString",
    "youtube/other",
    encodeURIComponent("https://example.org/"),
  ]) {
    const response = await get(id);
    assert.equal(response.status, 404);
    assert.equal(response.headers.has("location"), false);
  }
});

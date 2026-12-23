import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../dist/app.js";

test("retired site routes do not redirect browsers", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/sites/";
  const get = (path) => fetch(base + path, { redirect: "manual" });

  for (const id of ["middle-east-eye", "youtube", "unknown", "demo?url=https://example.org/"]) {
    const response = await get(id);
    assert.equal(response.status, 404);
    assert.equal(response.headers.has("location"), false);
  }
});

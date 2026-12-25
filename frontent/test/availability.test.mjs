import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("website and assistant badges reflect their independent status", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  t.after(() => vite.close());
  const { default: Availability } = await vite.ssrLoadModule("/src/components/common/Availability.tsx");
  const render = (props) => renderToStaticMarkup(React.createElement(Availability, props));
  assert.match(render({ website: true }), /Configured/);
  assert.match(render({ website: true, websiteStatus: "available" }), /Available/);
  assert.match(render({ website: true, websiteStatus: "unavailable" }), /Unavailable/);
  assert.match(render({ website: true, disabled: true, websiteStatus: "available" }), /Unavailable/);
  assert.match(render({ website: true, status: { state: "permission" } }), /Configured/);
  assert.match(render({ status: { state: "ready" } }), /Configured/);
  assert.match(render({ status: { state: "available" } }), /Available/);
  assert.match(render({ status: { state: "unavailable" } }), /Unavailable/);
});

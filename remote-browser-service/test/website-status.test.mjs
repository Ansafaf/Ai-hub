import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { trackWebsite } from "../dist/services/websiteStatus.js";

test("reports only current main-document results and supports recovery", async () => {
  const page = new EventEmitter();
  const frame = {};
  page.mainFrame = () => frame;
  const tracker = trackWebsite(page, "site-a");
  const events = [];
  const unsubscribe = tracker.subscribe((event) => events.push(event));
  const request = (status, opts = {}) => ({
    isNavigationRequest: () => !opts.subresource,
    frame: () => opts.otherFrame ? {} : frame,
    response: async () => ({ status: () => status }),
    failure: () => ({ errorText: opts.error ?? "net::ERR_NAME_NOT_RESOLVED" }),
  });
  const emit = async (type, req) => { page.emit("request", req); page.emit(type, req); await new Promise(setImmediate); };
  await emit("requestfinished", request(200, { subresource: true }));
  await emit("requestfinished", request(200, { otherFrame: true }));
  await emit("requestfinished", request(302));
  assert.equal(events.length, 0);
  await emit("requestfinished", request(200));
  assert.equal(events.at(-1).status, "available");
  assert.equal(events.at(-1).httpStatus, 200);
  await emit("requestfinished", request(503));
  assert.equal(events.at(-1).status, "unavailable");
  await emit("requestfailed", request(0));
  assert.equal(events.at(-1).status, "unavailable");
  const count = events.length;
  await emit("requestfailed", request(0, { error: "net::ERR_ABORTED" }));
  assert.equal(events.length, count);
  await emit("requestfinished", request(204));
  assert.equal(events.at(-1).status, "available");
  assert.equal(events.at(-1).websiteId, "site-a");
  assert(events.every((event, i) => !i || event.timestamp > events[i - 1].timestamp));
  unsubscribe();
  tracker.timeout();
  assert.equal(events.length, count + 1);
  assert.equal(tracker.current().status, "unavailable");
});

test("a delayed result from an older navigation cannot overwrite a newer one", async () => {
  const page = new EventEmitter();
  const frame = {};
  page.mainFrame = () => frame;
  const tracker = trackWebsite(page, "site-a");
  let resolveOld;
  const old = { isNavigationRequest: () => true, frame: () => frame, response: () => new Promise((resolve) => { resolveOld = resolve; }) };
  const current = { isNavigationRequest: () => true, frame: () => frame, response: async () => ({ status: () => 200 }) };
  page.emit("request", old);
  page.emit("requestfinished", old);
  page.emit("request", current);
  page.emit("requestfinished", current);
  await new Promise(setImmediate);
  resolveOld({ status: () => 503 });
  await new Promise(setImmediate);
  assert.equal(tracker.current().status, "available");
});

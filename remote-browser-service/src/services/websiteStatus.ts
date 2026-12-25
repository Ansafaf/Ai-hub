import type { Page, Request } from "playwright";

export type WebsiteStatus = {
  type: "website-status";
  websiteId: string;
  status: "available" | "unavailable";
  httpStatus?: number;
  timestamp: number;
};

export function trackWebsite(page: Page, websiteId: string) {
  let latest: WebsiteStatus | undefined;
  let navigation = 0;
  const requests = new WeakMap<Request, number>();
  const listeners = new Set<(event: WebsiteStatus) => void>();
  const report = (status: WebsiteStatus["status"], httpStatus?: number) => {
    latest = { type: "website-status", websiteId, status, ...(httpStatus === undefined ? {} : { httpStatus }), timestamp: Math.max(Date.now(), (latest?.timestamp ?? 0) + 1) };
    for (const listener of listeners) listener(latest);
  };
  const mainNavigation = (request: Request) => request.isNavigationRequest() && request.frame() === page.mainFrame();
  page.on("request", (request) => {
    if (mainNavigation(request)) requests.set(request, ++navigation);
  });
  page.on("requestfinished", async (request) => {
    if (!mainNavigation(request)) return;
    const response = await request.response();
    if (!response || requests.get(request) !== navigation) return;
    const status = response.status();
    // Redirect responses are intermediate, not the destination document.
    if (status >= 300 && status < 400) return;
    report(status >= 200 && status < 400 ? "available" : "unavailable", status);
  });
  page.on("requestfailed", (request) => {
    if (!mainNavigation(request) || requests.get(request) !== navigation) return;
    const error = request.failure()?.errorText ?? "";
    // Canceled or policy-blocked navigations do not establish site health.
    if (!error || /ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/i.test(error)) return;
    report("unavailable");
  });
  return {
    current: () => latest,
    timeout: () => report("unavailable"),
    subscribe(listener: (event: WebsiteStatus) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

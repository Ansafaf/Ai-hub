# AI Hub remote browser

Open **Remote Browser** on the AI Hub homepage or visit `/browse/demo`. Choose **Start session**. The Middle East Eye card opens a separate isolated session at `/browse/middle-east-eye`. A separate Node service starts a fresh, sandboxed Chromium process and nonpersistent context per user session. It sends viewport JPEGs over a WebSocket.

## Local setup

Use Node.js 24, npm and a Linux host that permits Chromium's user namespace sandbox. Run as a normal user. No API credentials are needed for this test. Leave existing secrets in their respective applications. Use the following commands from the repository root in separate terminals.

**Browser service**

```sh
cd remote-browser-service
npm ci
npx playwright install --with-deps --only-shell chromium
npm run build
npm start
```

Playwright's system package installer may require administrator privileges. Only install host packages with elevation. Run the service and tests unprivileged. The defaults in [.env.example](.env.example) work without a local .env file. To change them, copy that template to `.env` if the file does not already exist. Verify `curl -fsS http://127.0.0.1:4100/api/browser/health`. A successful health check confirms the HTTP process is responding. Starting a session tests the Chromium sandbox.

**Existing Express API** (for the portal header and other features)

```sh
cd backend-server
npm ci
npm run build
npm start
```

**AI Hub**

```sh
cd frontent
npm ci
npm run dev -- --port 5173 --strictPort
```

Visit [the demo](http://localhost:5173/browse/demo) using exactly this origin. A different scheme, host or port requires a matching `APP_ORIGIN` on the new service. Vite defaults to `http://127.0.0.1:4100` for browser sessions during development. Override `VITE_BROWSER_URL` in the frontend environment to point to another service origin. Keep `VITE_API_URL` pointed at the original API.

Try the counter, type a sample word in the text field, use the wheel, and visit page two. Test Back, Forward, Refresh, Fullscreen, Escape and Close session. Keyboard events are scoped to the focused viewport. Escape releases focus. Start a second session in a different tab to check isolation. Do not enter private information. This demo supports mouse and hardware keyboard controls. It does not implement audio, native mobile keyboards, file transfer, clipboard synchronization or arbitrary URL entry.

## Docker alternative

Use Docker Engine with Compose v2 on a host that permits sandboxed Chromium. Replace the first terminal above with the following commands.

```sh
cd remote-browser-service
docker compose config
docker compose up --build
```

Use `docker compose down` to stop. The host port is bound to loopback. Compose sets the service port to 4100 and reads the other settings from the environment or .env. The supplied limits are two CPUs, 2 GiB RAM, 256 PIDs, 512 MiB shared memory, and a 384 MiB ephemeral /tmp. Memory-backed files count toward the container's RAM budget. The container uses a read-only root filesystem and a non-root account. The [Playwright 1.66.1 seccomp profile](https://github.com/microsoft/playwright/blob/v1.66.1/utils/docker/seccomp_profile.json) is included as `seccomp_profile.json` following [Playwright's sandbox guidance](https://playwright.dev/docs/docker). Keep the profile and browser version aligned. If the host blocks user namespaces or the required syscalls, switch hosts. Do not disable sandboxing or use a privileged container. Bare Node runs lack the Compose cgroup limits, so apply equivalent OS limits when hosting outside Compose.

## Service contract

The browser service has its own HTTP and WebSocket listener. Only health and the inert test documents are accessible without an approved browser origin. A session is a temporary capability. The application has no account login for this prototype. Origin checks block unapproved web pages, but non-browser clients can supply an Origin header. Restrict network access or add authenticated admission at your gateway before exposing session creation publicly.

| Request | Behavior |
| --- | --- |
| GET /api/browser/health | Process health, no browser launch |
| POST /api/browser/sessions | Send JSON `{"site":"demo"}` or `{"site":"middle-east-eye"}` for direct mode, or `{"site":"demo","proxy":"singapore"}` for verified proxy mode, with the configured Origin. Proxy mode is not supported for Middle East Eye. HTTP 201 returns sessionId, token, expiry, observed client IP and proxy result. Extra destinations and query parameters are rejected. |
| GET /api/browser/sessions/:sessionId | Send the same Origin and `Authorization: Bearer TOKEN`. Returns connection state and expiry. |
| DELETE /api/browser/sessions/:sessionId | Same authentication. Closes Chromium and returns 204. Unauthorized and unknown IDs both return 404. |
| WS /api/browser/sessions/:sessionId/stream | Use protocols `["hub-v1","auth."+token]`. The server checks the origin and 256-bit random token before upgrade and negotiates only hub-v1. Only one socket may attach. |
| GET /demo/ and GET /demo/details | The controlled site's two fixed documents. No destination URL, redirect or third-party content. |

The stream carries binary JPEGs, state JSON and pong replies. Valid input types are click (normalized x and y), key (one character or a permitted navigation key), scroll (wheel delta), resize (320–1440 by 240–900), back, forward, refresh, ping and close. A bounded search command navigates only to the Middle East Eye search endpoint. There is no remote JavaScript, CDP or arbitrary URL command. Text input in the viewport is restricted to the demo sample field or news search field. The browser service does not log tokens, keys, search terms, page contents or frames. Turn off request-body, Authorization, Sec-WebSocket-Protocol and frame logging at reverse proxies and monitoring agents.

Creation is capped at eight starts per peer and 30 total per minute per process. GET/DELETE and upgrade attempts have separate limits. Controls are capped at 80 per second and 512 bytes each with a bounded queue. The default concurrent limit is two sessions, including launches. A new session must attach within 15 seconds. Connected sessions have no inactivity or absolute lifetime limit: the client sends an application heartbeat every 20 seconds while visible, and the server sends WebSocket ping frames every 20 seconds, terminating an unresponsive transport after 60 seconds. After an unexpected disconnect, its browser is retained for 120 seconds for authenticated reconnection; explicit close, page crash, shutdown or expiry releases it. The browser also closes when the user leaves the browser page. There are no persisted profiles. Background tabs may be suspended by the operating system and can only reconnect while their session remains within the grace period.

The former `IDLE_SECONDS` and `SESSION_SECONDS` settings are no longer used and can be removed from deployments. No new environment variables are required. Long-lived sessions occupy a slot and consume resources even while users read; size the host and set `MAX_SESSIONS` accordingly.

## Network verification

**Direct local mode** leaves `PUBLIC_DEMO_ORIGIN` empty. Chromium loads the actual bundled HTML in memory at a reserved test origin. No connection to an internal web server is allowed from the guest. The viewport shows measured WebSocket round-trip time using the client's monotonic clock, refreshed every eight seconds. Loopback and private addresses are excluded. No outbound IP is inferred from IPinfo, the main Express backend or the client.

**Optional Singapore proxy** uses a separate, non-streamed Chromium page to check IPinfo Lite on startup and every minute. The server sends verified IP and timing data over the authenticated socket. See the [Singapore proxy setup](../singapore-proxy/README.md) for the switch, TLS, IP checks and separate Express route.

**Public verification mode** requires a public HTTPS origin you control serving this same release.

1. Publish only the new service behind a trusted TLS ingress with WebSocket upgrades. Use a public DNS name with public IPv4 records. Protect session creation, preserve the two demonstration paths, challenge headers and exact response bytes, and disable caching, redirects and HTML rewriting. Set `PUBLIC_DEMO_ORIGIN` to the exact HTTPS origin of that service without a trailing slash, credentials, port or path. Configure a firewall to deny private, metadata and internal destinations for browser processes as defense in depth.
2. Set `APP_ORIGIN` to the exact Vercel origin. Set `VITE_BROWSER_URL` to the browser service HTTPS origin in Vercel, then rebuild AI Hub. Only the service URL is public. Use HTTPS and WSS in production. Do not forward the session token as a URL parameter.
3. For exactly one trusted reverse proxy, set `TRUST_ONE_PROXY=true` only if direct access is blocked and the proxy replaces incoming X-Forwarded-For with the verified client address. Otherwise keep it false and use direct peer information. With multiple proxy hops, establish a trusted client IP policy before interpreting the results. A proxy or shared egress can produce the same address for both connections.
4. Start a session from a different network. The session POST supplies the observed client address. Remote Chromium resolves the configured name through a prevalidated public IPv4 mapping and issues real HTTPS document requests with fresh challenges. The controlled site replies with the matching challenge and the observed request peer. A successful match, HTTP 200 and byte-for-byte document verification are required before display. The UI reports the request duration and remote public IP when observable. Reload the test page to repeat. Unavailable addresses stay unavailable.

For the bundled demo the server admits only the two verified documents. For Middle East Eye it permits only HTTPS GET requests to `www.middleeasteye.net`, pins its public IPv4 address for the session, and blocks other origins, POST requests, media, service workers, guest WebSockets and downloads. Same-origin redirects are allowed; other redirects are blocked. External resources and site features that require them may not work. Search typing is limited to the site's search input. The remote viewer samples this dynamic page at up to two frames per second and has no audio. Singapore proxy mode remains limited to the demo. YouTube remains disabled in the [remote registry](src/config/settings.ts). No public browser proxy is provided.

## Capacity, Render and scaling

The repository does not identify the deployed Render instance size. [Render's compute plans](https://render.com/docs/compute-plans) list Free at 0.1 CPU and 512 MB and Starter at 0.5 CPU and 512 MB. Neither is a recommended fit for two Chromium processes. Start evaluation with one session on 1 CPU and 2 GB, or two sessions on 2 CPUs and 4 GB. These are estimates. Measure peak RSS, CPU, bandwidth, startup latency and dropped frames under load before increasing concurrency.

[Render supports WebSockets](https://render.com/docs/websocket) on the same public port as HTTP. A new WebSocket can land on a different replica from its HTTP session. Use a single browser-service replica for this prototype. A separate Docker service must bind `HOST=0.0.0.0` and use the supplied PORT. Compose limits and seccomp configuration are not automatically applied to a Dockerfile deployment. Confirm that the platform actually permits the required sandbox and egress controls with a session smoke test. [Free services can spin down](https://render.com/docs/free), which can exceed the UI startup timeout. If sandbox capabilities cannot be verified, keep Express on Render and use a dedicated Linux VM with Docker Compose, TLS, authenticated ingress and firewall rules for the browser service. Scaling beyond one worker needs session-aware routing, distributed rate limits and per-worker resource enforcement. Keep Chromium state local to its owner.

**WebRTC evaluation.** JPEG over WebSocket keeps a single authenticated transport and works through ordinary HTTP reverse proxies. Captures are serialized, byte-identical frames are suppressed and capture slows to a stop after input settles. This suits an interactive static test page. It does not target video playback. For sustained animation or audio, evaluate a hardware-assisted video encoder, WebRTC congestion control and an authenticated data channel. Budget for signaling, [ICE and TURN relays](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Connectivity), network policy, server IP disclosure and additional infrastructure. WebRTC is not implemented here.

## Test commands

Run from this directory after installing the service, Playwright browser and frontend dependencies. No cloud keys are required.

```sh
npm test
npm run test:portal
```

The first suite uses real isolated Chromium processes for HTTP and WebSocket tests. The second builds the React portal in a temporary directory and drives a client Chromium against the real service on separate loopback origins. The other portal API and the proxy success test’s IPinfo reply are stubbed in that test. A separate local CONNECT test verifies proxy authentication and failure handling. Neither suite generates substitute browser images. Run `npm test` separately in `../backend-server` and `../frontent` for their regression suites. The public HTTPS verification flow and container startup require separate deployment checks.

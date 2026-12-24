# AI Hub deployment

Use Node.js 24 and npm for both projects. The existing frontend directory is spelled `frontent`. Publish the backend first so Vercel has the correct API URL.

## Render

Configure a [Render web service](https://render.com/docs/web-services) for the same repository.

| Setting | Value |
| --- | --- |
| Root directory | `backend-server` |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| Environment | `NODE_ENV=production`, `NODE_VERSION=24` |

Let Render supply `PORT`. Use the Environment panel for the following values. See [the backend template](backend-server/.env.example) for local defaults. Keep credentials in Render only.

| Backend variable | Setup |
| --- | --- |
| `YOUTUBE_API_KEY` | Required for YouTube. Create or select a [Google Cloud project](https://console.cloud.google.com/), enable [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com), then create an API key under Credentials. Restrict it to YouTube Data API v3. Use server IP restrictions only if they cover all Render egress addresses. No OAuth client is needed for these public reads. |
| `AEROLINK_API_KEY` | AeroLink LAT issues `aero_live_` keys. Keep the key server-side. LAT support remains disabled pending protocol verification. |
| `AEROLINK_BASE_URL` | AeroLink LAT's setup page specifies `https://aerolink.lat`. The backend recognizes this exact origin but will not send it requests until the API protocol is verified. |
| `AEROLINK_MODEL` | Exact model ID for the account; obtain it from the provider. Availability and the discovery API have not been verified. |
| `IPINFO_TOKEN` | Optional for authenticated [IPinfo Lite](https://ipinfo.io/developers) server IP lookup. Without it, the backend uses ipwho.is and ipapi.co. Location failure does not affect health. |
| `MEE_FEED_AUTHORIZED` | Defaults to false. Set to true only after obtaining written permission covering republication of Middle East Eye headlines and short RSS extracts in this application. No RSS API key is needed. |
| `MEE_IMAGES_AUTHORIZED` | Defaults to false. Enable separately only if the permission covers direct display of the feed images, including any third-party rights. Leave false if image rights vary by article. |

The [publisher’s terms](https://www.middleeasteye.net/terms-and-conditions) require express written permission for republication. The switches record your authorization decision. They do not grant a license. Without text permission the news API returns HTTP 503 and does not fetch or expose the feed. With permission, it reads only [the official RSS endpoint](https://www.middleeasteye.net/rss), strips markup, and takes a subheading or short lead. It never fetches article pages. The reader covers the current feed only. Older links can expire.

## Vercel

1. Set the project root to `frontent`, framework to Vite, Node.js to 24.x, install to `npm ci`, build to `npm run build` and output to `dist`.
2. Set `VITE_API_URL=https://YOUR-SERVICE.onrender.com/api` and `VITE_USE_MOCK=false` as shown in [the frontend template](frontent/.env.example). Rebuild after edits. All `VITE_` values are public.
3. Keep [vercel.json](frontent/vercel.json) in the frontend root. It routes direct loads of React pages to the application. The backend CORS allowlist remains `http://localhost:5173` and `https://ai-hub-tau-neon.vercel.app`. A new production domain or preview origin needs an explicit allowlist change before browser API calls will work.
4. Before public launch, review the [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies) and publish your application's own terms and privacy policy covering search, provider requests, retention, and embedded media. The YouTube screens link to Google's privacy policy and YouTube's terms. The [official player](https://developers.google.com/youtube/iframe_api_reference) needs browser access to YouTube and a valid HTTP referrer. Keep the origin visible to the player. Age, region and owner restrictions still apply.

## Optional Singapore proxy

The [local proxy configuration guide](singapore-proxy/README.md) covers the authenticated TLS listener, browser session toggle, and optional Express setting for AeroLink. Both routes default to direct connections. The existing server status IP identifies the main backend.

## Remote browser

The old website redirects are retired. The homepage opens `/browse/demo` inside AI Hub. Middle East Eye and YouTube are disabled as remote destinations. The separate existing reader and video pages keep their own API settings. See the [browser service guide](remote-browser-service/README.md) for setup, sandbox requirements, network verification and deployment. Set `VITE_BROWSER_URL` to the independent service origin in Vercel. The Express API URL and CORS configuration are unchanged.

## Verify the release

- Open `/server-status` on the frontend. Health and outgoing IP verification run independently. Configured means no recent provider result. The per-service indicators use the most recent real backend request, generally within ten minutes. They do not test playback.
- For Claude, follow the AeroLink checks below.
- Open `/news/middle-east-eye`. When authorized, filter by section, search and open a summary. Otherwise expect the permission notice.
- Open `/youtube`, search once, select a video, then reload the watch URL. Check that the browser receives metadata from Render without an API key. Video, player scripts and thumbnails load through the browser's own network. An unavailable video or a failed channel request should leave the rest of the application usable.
- Inspect Render logs for errors and [Google Cloud quota usage](https://developers.google.com/youtube/v3/determine_quota_cost). Public API routes can consume a shared quota. For multiple replicas, coordinate limits and cache state across processes or apply a shared gateway rate limit.

## Claude through AeroLink

**AeroLink LAT is not yet enabled.** Its [public setup page](https://aerolink.lat/download) identifies the base origin and key format, but does not document the API endpoint, authentication header, Messages format, or model-discovery procedure. Obtain official API instructions before enabling requests. The LAT configuration fails closed and does not send the key or chat history. Do not put gateway secrets in Vercel.

The legacy integration below applies only to the distinct `www.aerolink.ink` provider; its API protocol is not evidence of AeroLink LAT compatibility. Set all three AeroLink variables on the Render backend and redeploy only when using that legacy provider. Keep existing unrelated environment variables unchanged. Chat history is sent to the configured provider.

1. Check `GET /api/health` and `GET /api/services` on your Render URL. The Claude state should be `ready` before the first request. This only validates local configuration. Neither endpoint sends a chat request.
2. Confirm that the deployed frontend has mock mode disabled. To verify the live connection, open Claude and send a short, non-sensitive message such as “Remember the word apricot.” Follow up with “What word did I give you?” Both turns can consume AeroLink credits.
3. In browser developer tools, check that `POST /api/chat` returns HTTP 200 with a non-empty `reply` and that the second request includes the previous user and assistant messages. There should be no browser request to AeroLink or API key in the client. Confirm the model and usage in the AeroLink dashboard. The Claude service state should now be `available`.

The [legacy AeroLink documentation](https://www.aerolink.ink/docs) is for the separate `.ink` service. On failure, check the HTTP status and the safe reason code in Render logs. The existing UI uses generic messages for some failures.

| HTTP status | Action |
| --- | --- |
| 400 or 413 | Check the message format or start a shorter conversation. |
| 401, 402 or 403 | Check the token, balance or account access respectively. |
| 404 | Check the exact model ID and plan availability. |
| 429 | Wait for the Retry-After interval. |
| 502, 503 or 504 | Check the gateway response, missing configuration or timeout. The backend does not retry a potentially billable request. |

The JSON limit is 1 MiB. A conversation can contain up to 100 messages and 100,000 total text characters. The backend allows 12 chat requests per client and 60 total per process per rolling minute. The chat limiter uses the socket peer locally and the Cloudflare client address for public Render ingress. Keep Render private-network callers trusted, as described in [Render’s proxy guidance](https://render.com/articles/host-pocketbase-on-render). Limits reset on restart. Coordinate shared limits if scaling beyond one process. The upstream timeout is 85 seconds. Disconnecting cancels the local fetch but cannot guarantee a billing reversal.

## HTTP endpoints

All paths below use GET. An unavailable provider returns a safe message. Rate limits return 429 with Retry-After. A missing credential or permission returns 503.

| Path | Result |
| --- | --- |
| `/api/news/middle-east-eye` | Latest permitted feed as an items array. Search, category selection and load more run on the current snapshot. |
| `/api/news/middle-east-eye/:id` | Summary for an ID returned by the feed. No client-supplied fetch URL. |
| `/api/youtube/search` | Popular chart by default. Pass `q` for a search and `pageToken` for the next or previous page. |
| `/api/youtube/videos/:videoId` | Public video metadata and embed eligibility. The player checks actual availability. |
| `/api/youtube/channels/:channelId` | Channel identity and playable recent uploads. YouTube [retired related-video search](https://developers.google.com/youtube/v3/revision_history). |
| `/api/services` | Configuration and recent service observations, without credentials or live probes. |
| `/api/health` and `/api/server-info` | Existing health and outbound IP endpoints. |

Successful news reads, YouTube result pages and channel responses are cached for ten minutes. Video detail reads are cached for five minutes. Identical concurrent requests share work. The backend limits outgoing YouTube requests to 60 per minute and searches to 100 per rolling 24 hours per process. A search page uses one search call and up to one batch lookup. The popular chart and channel uploads do not use the search budget. Provider cooldowns also apply. Restarting clears in-memory state and does not reset provider quotas.

## Local checks

Create any missing local `.env` files from the corresponding examples. Preserve existing secrets. Use a separate terminal for each service. The Vite development proxy reads the backend port.

```sh
cd backend-server
npm ci
npm test
npm start
```

```sh
cd frontent
npm ci
npx playwright install chromium
npm run lint
npm test
npm run dev
```

Both test commands include TypeScript builds. Browser tests run against the built frontend. Automated tests intercept external traffic and require no live keys.

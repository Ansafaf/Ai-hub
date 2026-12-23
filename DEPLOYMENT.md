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
| `ANTHROPIC_API_KEY` | Required for live Claude chat. Keep the existing key or [create one in the Claude Console](https://platform.claude.com/docs/en/get-api-key). |
| `IPINFO_TOKEN` | Optional for authenticated [IPinfo Lite](https://ipinfo.io/developers) server IP lookup. Without it, the backend uses ipwho.is and ipapi.co. Location failure does not affect health. |
| `MEE_FEED_AUTHORIZED` | Defaults to false. Set to true only after obtaining written permission covering republication of Middle East Eye headlines and short RSS extracts in this application. No RSS API key is needed. |
| `MEE_IMAGES_AUTHORIZED` | Defaults to false. Enable separately only if the permission covers direct display of the feed images, including any third-party rights. Leave false if image rights vary by article. |

The [publisher’s terms](https://www.middleeasteye.net/terms-and-conditions) require express written permission for republication. The switches record your authorization decision. They do not grant a license. Without text permission the news API returns HTTP 503 and does not fetch or expose the feed. With permission, it reads only [the official RSS endpoint](https://www.middleeasteye.net/rss), strips markup, and takes a subheading or short lead. It never fetches article pages. The reader covers the current feed only. Older links can expire.

## Vercel

1. Set the project root to `frontent`, framework to Vite, Node.js to 24.x, install to `npm ci`, build to `npm run build` and output to `dist`.
2. Set `VITE_API_URL=https://YOUR-SERVICE.onrender.com/api` and `VITE_USE_MOCK=false` as shown in [the frontend template](frontent/.env.example). Rebuild after edits. All `VITE_` values are public.
3. Keep [vercel.json](frontent/vercel.json) in the frontend root. It routes direct loads of React pages to the application. The backend CORS allowlist remains `http://localhost:5173` and `https://ai-hub-tau-neon.vercel.app`. A new production domain or preview origin needs an explicit allowlist change before browser API calls will work.
4. Before public launch, review the [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies) and publish your application's own terms and privacy policy covering search, provider requests, retention, and embedded media. The YouTube screens link to Google's privacy policy and YouTube's terms. The [official player](https://developers.google.com/youtube/iframe_api_reference) needs browser access to YouTube and a valid HTTP referrer. Keep the origin visible to the player. Age, region and owner restrictions still apply.

## Verify the release

- Open `/server-status` on the frontend. Health and outgoing IP verification run independently. Configured means no recent provider result. The per-service indicators use the most recent real backend request, generally within ten minutes. They do not test playback.
- Open the Claude card and send a test message if desired. This uses the Claude account's API credits.
- Open `/news/middle-east-eye`. When authorized, filter by section, search and open a summary. Otherwise expect the permission notice.
- Open `/youtube`, search once, select a video, then reload the watch URL. Check that the browser receives metadata from Render without an API key. Video, player scripts and thumbnails load through the browser's own network. An unavailable video or a failed channel request should leave the rest of the application usable.
- Inspect Render logs for errors and [Google Cloud quota usage](https://developers.google.com/youtube/v3/determine_quota_cost). Public API routes can consume a shared quota. For multiple replicas, coordinate limits and cache state across processes or apply a shared gateway rate limit.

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

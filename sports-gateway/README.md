# Browser-free Sports for Digitaloxide Home

Digitaloxide's VPS sometimes receives HTTP 502 from ESPN even though Safari can read the game. This optional Cloudflare Worker acts as a **restricted, cached public-data fetcher**. No browser needs to remain open.

## Setup

1. Create/sign in to a Cloudflare account and configure Wrangler.
2. From `sports-gateway`, run `npx wrangler deploy`.
3. Copy the deployed HTTPS Worker URL (example: `https://digitaloxide-sports-gateway.<account>.workers.dev`).
4. In Dokploy, open the **calendar** service environment variables and set:
   `SPORTS_ESPN_PROXY_BASE=https://<your-actual-worker-domain>`
5. Redeploy the Compose dashboard/calendar services, preserving existing volumes.
6. Test `https://dashboard.digitaloxide.online/api/calendar/public/nfl?team=SEA`. During a live game it should return a game object, and `/api/calendar/public/nfl/live?eventId=<real ESPN event ID>` should return play details.
7. Leave Safari closed; run Apple TV v1.5.8 or later. Once the server can fetch the game directly, tvOS no longer needs the web relay. 

This is an **optional fallback**; direct ESPN access remains first choice. The Worker only accepts a known set of sports API paths, supports public JSON, and caches requests briefly. It stores no credentials, pairing tokens, or personal data.

**Reliability:** ESPN feeds are unofficial; rate limits, CORS, and availability can change. Cloudflare may also be blocked. Always verify on the actual server before relying on this in production.

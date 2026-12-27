# Digitaloxide Home Dashboard v1.0

Static dashboard for GitHub Pages. Upload all files in this directory to a repository root, then Settings → Pages → Deploy from a branch → main / root. Open the published HTTPS URL. No build step. For local testing run `python3 -m http.server 8000` in this directory.

## Unified five-box dashboard

All browser dashboards now use the same responsive layout: two equal main boxes at the top, two at the bottom, and a full-width market/facts box beneath them. Landscape screens fill their viewport; narrow or very short browser windows can scroll.

- Open **Admin → Widgets & layout** to set the master or selected display's four rotating widget slots and choose Stocks, Random facts, or alternating content for the bottom box. Set its rotation and compact/balanced/large height.
- Open **Admin → Dashboard Profile Studio** to set those same five boxes for a named profile, preview it, save it and assign it to displays. Existing profile colors and per-display controls still apply.
- Existing browser-specific slots take precedence, including independent Today’s Weather and 7-Day Forecast cards. Where no browser slots were saved, the existing four-slot Apple TV settings are reused, regardless of the former Apple TV-style toggle. Older configurations with only widget order and visibility use those visible widgets in four rotating slots, with stocks in the dedicated bottom box. No pairing or account migration is required for this layout change.
- The server still accepts the existing four-entry `tvSlots` and legacy display/control fields for native tvOS compatibility. The native app itself is not in this repository, so its interface remains unchanged until it is updated separately.
- The detailed ticker supports continuous scrolling or timed pages, compact or detailed cards, and optional charts and session prices. Percentage changes refer to the previous close.

**Validation:** `npm test --prefix calendar-server` runs the account, migration and layout regression tests. The browser test uses mocked API responses so it does not contact production services: install Playwright and Chromium, then run `node tests/browser-layout.cjs` (or set `CHROMIUM_PATH` to an installed Chromium executable). The GitHub workflow runs both.

## Included
Local clock, ZIP/city weather search (US ZIP via Zippopotam.us), Open-Meteo forecast, US NWS alerts, original full weather/radar and clock pages, settings, widget visibility/order, fullscreen, manual night dimming, local backups, basic ICS file import, manual voyage countdown and energy estimate, service shortcuts, optional read-only connector feed. Settings are browser-local. PWA shell caching is included; installation depends on browser support. Live data needs internet. Weather detail page has its own preferences; selecting a location in the dashboard also updates its saved location. Weather APIs have their own usage terms.

## Optional Digitaloxide Connect contract (not deployed)
Configure an HTTPS endpoint and a short-lived read-only bearer token in Connections. Token stays in memory and must be reentered after reload. The endpoint should return JSON with optional fields:

```json
{"voyage":{"name":"Example voyage","startDate":"2027-11-01","ship":"Norwegian Aqua","port":"Port Canaveral"},"events":[{"title":"Example event","date":"2027-11-01T09:00:00-08:00"}],"music":{"title":"Example song","artist":"Example artist","device":"Living room","state":"playing","artwork":"https://example.com/art.jpg"},"energy":{"percent":80,"load":300,"solar":100,"capacity":5}}
```

This is a proposed contract, not a live service. Backend should authenticate every request, use exact allowed GitHub Pages origin for CORS (including OPTIONS and Authorization header), return Cache-Control: no-store, rate limit, and store upstream secrets server-side. Never publish credentials in GitHub. Use separate per-user scoped revocable tokens. Avoid exposing private feeds publicly. Calendar connector should expand recurrence and normalize timezone-aware timestamps. Apple Music can use a compatible Home Assistant or Mac playback source; MusicKit playback and controls are not implemented. Apple account-wide live playback is not available through the standard catalog API.

## MyVoyageBoard integration proposal
Add a separate authenticated read-only endpoint (e.g. /api/dashboard-feed.php) to MyVoyageBoard after reviewing its current code. Select the earliest upcoming booked voyage belonging to the token owner, excluding hidden/cancelled/completed records according to explicit user settings. Do not treat dream voyages as booked. Return only approved name, startDate, ship, departure port, and optionally ship photo/itinerary in a future schema. No payments, documents, cabin, booking number or credentials. Issue/revoke tokens from Account Settings → Connected Apps; store token hashes and scopes server-side. The optional connector can relay this response as the `voyage` property. No production changes are included. Countdown uses device-local midnight on departure date, not exact sailing time.

## Limitations
Basic ICS import skips recurring events and treats non-UTC dates as local; no live iCloud/Google/Outlook connection is included. No live Apple Music, Apple TV, EcoFlow, Immich, Mealie or server monitoring backend is included. Widget ordering uses arrows, not drag/resize. No cloud sync or photo slideshow yet. Manual energy estimates omit losses and assume steady net load. Settings backups include imported event titles and manual voyage information; keep private. Original weather page loads third-party radar only on request. No actual private account credentials or production API were tested.
## Multi-user accounts

See [Account migration and invitation setup](MULTI_USER_SETUP.md) before upgrading an existing installation.


### Shared dashboard time (v4.8)

In Admin, open **My account → Date & time** and save your time zone (for example, Pacific Time / America/Los_Angeles). Existing accounts default to device-local time until configured. The Default Dashboard and existing profiles inherit the account setting. In **Dashboard Profiles → Appearance → Date & time**, a saved profile or individual custom display can explicitly select another zone or return to inheritance.

Browser displays, including Raspberry Pi Home OS kiosks, sample the server clock during the existing 15-second settings polling and advance it using a monotonic clock between network responses. Time zone rules handle daylight saving automatically. A paired display caches its last effective zone for offline restarts; after a restart without a server connection, the device clock is used until synchronization resumes. Weather sunrise and sunset stay in the forecast location's time zone. Keep the Pi system clock synchronized separately for HTTPS and OS tasks. Existing native tvOS/iPadOS clients remain compatible with the extended API but need a native update to consume the new fields.

Redeploy both the dashboard web service and calendar backend. No Pi image change is needed for the centralized browser clock.

### Viewing distance and stock logos

In **Admin → Dashboard Profiles → Appearance → Text size & viewing distance**, select Standard (unchanged), Up close, Across the room, Far away, or Custom, and optionally enter the physical screen diagonal. A 14-inch screen approximately 7 feet away is a good starting point for **Across the room / 14 inches**. The effective font preference is about 141% before fitting the available card area. Override an individual position under **Appearance → Card appearance → Text size** (80–160%). The existing clock and current-weather sizing remain unchanged by distance presets.

In **Widgets → Stocks**, choose company logos, name visibility and logo size. Intraday charts, session prices, market status and scrolling/rotation remain independent. Logos are fetched through the calendar service from a fixed list of known issuer domains, cached for 24 hours, and may be unavailable; the symbol always stays visible.

Home OS's Night button now dims using a non-interactive fixed overlay rather than filtering the entire body. The dashboard viewport cannot scroll; settings retain their internal scrolling. This is a dashboard web update and does not require reflashing a paired Home OS display.


### Automatic dashboard deployment (v4.10.2+)

Paired browser and Home OS displays check the same-origin `dashboard-version.json` approximately every minute. A refresh requires the deployed HTML meta tag and Calendar API `/health` release to match the manifest, and a successful authenticated dashboard status request. Both Dokploy services must be deployed. The service worker only falls back to explicitly precached public static files, never APIs, authenticated pages or the live release manifest. When releasing, bump the version in the manifest, `app.js`, Calendar API, HTML and Admin header, and bump the app/admin/service-worker cache versions. CI checks that release identities agree.

A browser reload preserves its URL, local and native pairing credentials, settings and OS partitions. It waits for web settings, native settings focus/launch grace, night/scheduled sleep, pairing, active announcements and sports/Plex takeovers; deferred checks repeat every 15 seconds. A per-tab session history prevents repeated reloads into stale HTML. If that guard prevents a reload, use the existing Refresh display action after verifying deployment. Existing displays must load v4.10.2 once before they can detect later releases. Connected displays reports the last version from a real app heartbeat, separately from OS/native app versions. Offline devices show their last reported version; older clients may not report a version.

This is a browser feature, not a signed Home OS update. Existing Home OS builds do not expose an autonomous background OS-maintenance indicator to the webpage; native foreground device settings are protected by focus and launch grace, and OS updater/rollback logic remains unchanged. Native Apple TV/iPad applications retain their distinct update mechanism.

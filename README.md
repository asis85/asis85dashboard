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

## MyVoyageBoard photo layout (v4.15.12)

Profiles → Widgets → MyVoyageBoard → Ship photo layout offers Photo above details (default), Side by side, and Automatic. Automatic uses the allocated card dimensions. Stacked mode centers the uncropped ship photo above the full-width voyage name, port, countdown, and voyage count, adapting text to fit the viewport. The photo-off option keeps a full-width text-only card.

## MyVoyageBoard widget settings (v4.15.10)

Profiles → Widgets → MyVoyageBoard shows the household connection and next booked voyage. Each profile can hide the ship photo or countdown, and select a rotation interval (15, 30, 60, 120 seconds or next voyage only). Existing profiles default to photo and countdown on and 30-second rotation. Manual voyage settings remain saved in the collapsed fallback section and are only used when disconnected.

## MyVoyageBoard connected service (v4.15.9)

Install the MyVoyageBoard read-only API v1 add-on first. In MyVoyageBoard,
go to **Account Settings → Connected Apps**, generate a Command Center token,
and copy the HTTPS connector endpoint. In Command Center, open
**Admin Portal → Connected Services → MyVoyageBoard**, paste both values, and
choose **Test & save connection**. The connection is household-specific and
stored in the existing AES-256-GCM encrypted calendar data volume. Preserve
the volume and its encryption key when redeploying. Tokens never appear in
dashboard settings, display responses, or exported layouts.

The server accepts only the exact HTTPS dashboard-feed.php path on
myvoyageboard.com or www.myvoyageboard.com, with an optional IANA timezone.
Redirects are disallowed: use the canonical URL copied from MyVoyageBoard.
It tests a replacement token before saving, and limits API response sizes.
The service syncs every five minutes, including while displays sleep;
authorized dashboards poll the local sanitized feed about every 30 seconds.
No changes to existing calendar, Plex, profile, or pairing credentials are
required. Select the MyVoyageBoard widget in Dashboard Profiles to display
the earliest upcoming booked cruise, rotating multiple cruises every 30 seconds.
Ship pictures are matched by name using the established MyVoyageBoard photo
paths. Countdown uses the display's selected time zone and departure date,
not exact sailing time. The feed URL's timezone controls the upstream date
boundary.

**Sync now** checks an existing connection (with a short anti-flood interval).
Temporary failures retain the last successful non-departed voyages and show a
stale indicator; a rejected/revoked token clears the cached feed and prompts
reconnection. An authoritative empty feed shows no upcoming voyages instead
of reviving a manual cruise. **Disconnect** removes the token and its snapshot;
manual profile countdowns remain saved. To revoke the originating token as
well, revoke it in MyVoyageBoard. This change targets the web dashboard, Admin
Portal and browser-based Home OS displays; native apps need their own relay
consumption update if they do not already use the web dashboard. No OS OTA
is necessary.

API: admin session and existing same-origin write guards protect
`/api/calendar/integrations/myvoyageboard` (GET/PUT/DELETE) and
`/api/calendar/integrations/myvoyageboard/refresh` (POST).
`/api/calendar/dashboard-sync/myvoyageboard` is an authenticated read-only
relay for authorized paired displays and signed-in users; it returns only
approved voyage name, date, ship and departure port plus sanitized connection
status. Saved profile and draft previews use the same tenant-scoped service.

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

## Dashboard layout library (v4.15.13)

In Admin → Dashboard Profiles → Layout, choose Classic Grid, Featured Left, Featured Right, Featured Top, Dual View, Information Grid, Command Center Pro, or Fullscreen Rotation. Edit each layout independently; switching back restores its saved widget sequence and rotation intervals. Drag a card onto another card (or use Swap cards) to exchange their assignments. The bottom Stocks/Facts/News strip remains independently optional, with its existing style and rotation settings. Featured column widths are adjustable. The actual live preview uses the same layout rules as the paired browser dashboard.

In Admin → Connected Displays → Manage → Layout schedule, enable Automatic layout switching for that specific display and add unique local start times (up to twelve per day). The schedule repeats daily in that display's effective time zone, including the last entry carrying through midnight. It uses the layout's assignments in the display's assigned/current profile. Disable the schedule to return to the profile default. Full-screen overlays and takeovers defer the switch until they close; no screen power or profile assignment changes are made by this schedule. Unpaired admin previews ignore schedules.

Existing profiles default to Classic Grid and retain their current four card assignments; native apps continue to use their legacy four-card layout. Browser dashboards (including Command Center OS) receive the new library without a separate OS OTA.

### v4.15.14: News eligibility

News now loads when selected in any saved browser layout, even if the classic layout and optional bottom strip do not contain News. This also covers displays switching to alternate layouts on a schedule. Existing feed settings and data security are unchanged.

### v4.15.15: Clearer layout scheduling

Connected Displays now separates Layout schedule from Screen schedule. A labeled on/off switch explains the default and scheduled behavior, and an empty state explains how to add a layout change. The existing per-display saved schedules and API remain unchanged.

### v4.15.17: Per-display weekly dashboard profile schedules

Under Connected displays → Manage → Layout schedule, choose a start time, assigned or named profile, profile default or layout override, and every day/weekdays/weekends/custom days. The most recent scheduled entry continues until the next entry (including overnight), and the assigned/custom dashboard is the fallback when disabled. Times use the assigned display zone; for Device local time the updated display reports its IANA zone. Active/next summary and Apply now (until the next scheduled occurrence) are per display. Existing layout-only schedules are preserved; the server resolves weekly/profile schedules only for capable clients. Update Apple TV and iPad to Build 37 to support the enhanced schedule; no OS OTA needed. Display profiles remain unchanged, deletion is protected when referenced by schedules, and full-screen takeovers defer switching.

### v4.15.16: Native layout scheduling capability

Apple TV and iPad Dashboard 1.2 Build 34 and newer report support for the layout library on their device-token-authenticated heartbeat. Their Layout schedule tab becomes editable after the updated client connects; older native builds retain the Classic Grid and display upgrade instructions. The setting remains isolated to each paired display.

### v4.15.18: Dashboard Builder and dashboard-first scheduling

Dashboard Builder creates reusable dashboards and lists their default assignments and saved schedule slots, including disabled schedules. Connected Displays offers a direct Dashboard schedule link for each display. Each slot selects a dashboard and days; the layout override lives under Advanced and defaults to the selected dashboard's layout. Copy another display's saved schedule into a draft, review it, then save. Assigned-dashboard entries remain relative to the destination display's default. Existing profiles, schedules, endpoints and native Build 37 compatibility are unchanged.

### v4.15.19: Preview and test a scheduled dashboard
- Preview any saved dashboard selected in an unsaved time slot at the target display's reported resolution, without applying changes.
- Test a slot for 30 seconds, 1 minute (default), 2 minutes or 5 minutes on an online, schedule-capable paired display. Tests are temporary and scoped to the individual display. End test cancels a queued test or requests restoration.
- The timer begins at the next safe paired check-in. A blocked view, sleeping display or lost connection can delay restoration; the current schedule is resolved again on the next safe check-in, including schedule boundaries crossed during a test. Tests expire after two minutes if they cannot start.
- Native Apple TV/iPad Build 37+ uses the existing schedule-selection protocol; no change to saved profiles, device assignment, schedule or manual Apply now behavior.

### v4.15.20: Intelligent Adaptive Widgets
- Widget geometry follows its allocated card, not the viewport alone, including scheduled layout transitions and true-resolution previews. Compact/standard/featured/fullscreen modes are automatic; existing viewing distance and text preferences are retained.
- Narrow clocks wrap event and occasion text, stack information when space permits, and fit the time and date against actual dimensions. Calendar pages, forecasts, mini calendar, voyage, news, messages, tracking, chores, media and general widget content adapt independently; photos retain aspect ratio and the stock/fact bottom strip keeps its existing measured fitting.
- Fixed display geometry refits on container-only resizing, content updates and layout switches. Normal phone browsers retain flowing layouts.

### v4.15.21: Unified Photo Library

- Create reusable uploaded or linked iCloud albums from Photo Library. Choose any number of albums in Dashboard Builder → Photos; use the existing iCloud link as a fallback or import it with one click.
- Reuse linked and uploaded albums in Photo Frame. Paired photo access is limited to the active dashboard or assigned Photo Frame albums; previews use the signed-in household.
- Native iPad/Apple TV builds continue using their existing iCloud settings until updated separately.

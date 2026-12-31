# Digitaloxide Home v3.0 — Remote Display Manager

The existing Digitaloxide dashboard remains at **https://dashboard.digitaloxide.online/**. The new administrator portal is **https://dashboard.digitaloxide.online/admin**.

## Deployment

Redeploy the **whole Dokploy Compose project** from the latest `main` branch. Both the `dashboard` and `calendar` services must be rebuilt.

Do not delete the `calendar_data` volume. Administrator credentials, shared dashboard configuration, paired display records, iCloud connections, and EcoFlow credentials remain stored in the encrypted server file inside this persistent volume.

No additional database, separate subdomain, service, or environment variable is required.

## Sign in to Admin

1. Open `https://dashboard.digitaloxide.online/admin` on a computer or phone.
2. Sign in with the **existing Calendar Connect administrator password** (not an Apple password).
3. The admin page shows the shared dashboard editor, connected displays, and a pairing-code approval form.
4. If you have not yet published a shared dashboard, make sure the master settings are configured as intended and select **Save changes to all screens**.

## Pair a new TV

1. On the TV, visit **https://dashboard.digitaloxide.online/pair**. A dedicated six-digit pairing screen opens, even if the browser was paired previously. When approved, it automatically opens the dashboard.
2. On the computer/phone, visit **/admin**, enter the code and a device name, and select **Approve TV**.
3. The TV checks for approval automatically. It receives its own randomly generated, read-only device credential (no typing a password on the TV).
4. Once connected, the TV downloads the master dashboard. Administrators can remotely update the shared layout while the TV remains on-screen.
5. Repeat for each TV, tablet, or wall-mounted screen. Each device has its own independent credential.

Codes expire after **5 minutes** and are rate-limited. If expired, select **New code** on the TV.

Older displays paired with the original long shared key remain supported; they do not appear in the new per-device inventory until re-paired with the new six-digit process.

## Remote device management

In **/admin → Connected displays**, administrators can:
- Rename a display.
- Set **Fit screen** for that device.
- Set **Wall mode** (hide nonessential interactive links).
- Switch on **Clock only** remotely.
- Request a **Refresh TV** (the browser reloads when it next checks in).
- Remove a device and revoke its individual access.

A display sends a lightweight heartbeat every ~15 seconds; **Online** means it checked in within approximately 75 seconds. The portal shows the latest available screen dimensions and last-seen time. Heartbeats do not trigger a page reload.

**Clock only** is a remotely selected mode, not yet a timed automatic night schedule. The app cannot switch a TV's physical power on/off without a separate TV integration.

## Shared dashboard editor

The admin page edits the same master configuration already used by **Dashboard Sync**:
- Move widgets up/down, show/hide them, and select Small/Medium/Wide sizes.
- Change stock tickers, rotating stock count and interval, and mini-chart visibility.
- Choose the NFL team.
- Look up a weather location (city/ZIP) and save coordinates.
- Change the public iCloud Shared Album link and photo rotation interval.
- Edit the manually displayed next voyage information.

Press **Save changes to all screens**. The master revision is updated on the server, and paired displays poll for changes about every 15 seconds without interrupting photo rotation.

For private calendar and EcoFlow account setup, visit the existing dashboard **Settings → Calendars** or **Settings → Home Energy** from an administrator browser. Device tokens do not grant account-management privileges.

## Security and storage

- Admin authentication reuses the existing signed, HTTP-only Calendar Connect session cookie.
- Pairing requests are short-lived and must be approved by an authenticated administrator.
- Each display gets a unique 256-bit credential; the server stores only its SHA-256 hash.
- Display tokens can read dashboard settings plus limited calendar/EcoFlow display data, but cannot edit them or read passwords/OAuth tokens.
- All shared master settings and device records are encrypted at rest in the existing persistent Docker volume.
- A revoked display credential stops working on the next authorization check.
- The Admin Portal requires HTTPS through your existing reverse proxy.
- Anyone with physical or browser access to a paired TV can potentially view the dashboard and its locally saved credential. Treat paired displays as trusted household devices.

## Troubleshooting

- **Admin asks for password:** Use the password configured in Calendar Connect, available through the main dashboard's Settings → Calendars.
- **Pairing code expires:** Generate another on the TV and approve it within five minutes.
- **TV doesn't update:** Check the device's Online/Last seen status in /admin and review the `calendar` and `dashboard` service logs in Dokploy.
- **Admin page shows a 404:** Redeploy the entire Compose project. The Dockerfile must include `admin.html` and `admin.js`.
- **TV shows the old page:** Refresh or restart the TV browser after deployment; the service worker cache is versioned.
- **Master settings missing:** Publish the dashboard in the main Settings → Dashboard Sync section or save the configuration from /admin.

No connected account should have to be reauthorized solely to deploy Remote Display Manager.

## v3.5 — Choose where dashboard changes go

The Admin Portal now includes **Send dashboard changes to** with a destination picker. Administrators may select:

- **All displays · Shared master:** Updates the existing master dashboard. TVs that follow the master receive the changes.
- **A named paired display:** Loads that TV's effective settings and lets you save a separate configuration for that TV only. Its own custom layout and widget preferences are stored encrypted in the existing `calendar_data` volume.

The device selector includes online and offline paired TVs. A TV does **not** need to be online when you save its settings. It will retrieve its custom configuration on the next sync, generally within 15 seconds after reconnecting.

### Change a single TV

1. Open `https://dashboard.digitaloxide.online/admin` and sign in.
2. Under **Send dashboard changes to**, select the named TV instead of the master.
3. Choose **Widgets & layout**, **Smart Experience**, **Stocks**, **Sports**, **Weather**, **Photos**, or **MyVoyageBoard** and edit the settings.
4. Click **Save to [TV name]**. This creates or updates settings for that TV only. The other TVs and shared master remain unchanged.
5. To undo per-TV customization, select the TV and click **Use shared master for this TV**.

### How inheritance works

A newly paired TV follows the master until you save a custom configuration to it. Once customized, its configuration is **independent**: subsequent master changes do not overwrite its settings. Click **Use shared master for this TV** to clear the override and resume inheriting all shared settings.

Device-only controls such as **Fit screen**, **Wall mode**, **Clock only**, and **Refresh TV** remain in the **Connected displays** section and remain independent from the chosen master or custom dashboard.

If there are unsaved Admin edits, changing the destination asks for confirmation before discarding them. Concurrent saves check the selected document's revision to avoid overwriting changes made by another administrator.

**Compatibility:** The original long-key paired displays can continue following the master but cannot be targeted individually; pair them using the newer six-digit `/pair` flow so they appear in Connected displays.

### Deployment

Redeploy both the `dashboard` and `calendar` services from the latest branch. The dashboard footer and Admin Portal should show **v3.5**. Do not delete your existing persistent volume or re-pair already registered TVs.

## v3.6 — Samsung TV online status troubleshooting

A Samsung TV should report **Online** after its browser has loaded the dashboard and successfully checked in with the server. The status updates from a lightweight dedicated heartbeat script (`display-heartbeat.js`) every 15 seconds, independently of the main `app.js` dashboard initialization. This is important for older TV browsers that might fail to run a newer JavaScript feature while still displaying part of the page.

The dedicated `/pair` page now verifies the first heartbeat before redirecting to the dashboard. If it cannot reach the server, the TV stays on the pairing page and shows a connection error instead of silently appearing Offline. The backend also allows a missing `Origin` header specifically for an authenticated device heartbeat; all other administrative write protections are unchanged.

**If your TV still shows Offline:** Redeploy both the `dashboard` and `calendar` services, open `/pair` again on the TV, approve the new code from `/admin`, and verify the display reports a successful connection. Keep the browser on the dashboard. In Admin, click **Refresh** under Connected displays. If a JavaScript startup error is detected, the device card can show the error text under Last seen. This status represents browser connectivity, not TV power or physical network status.

## v3.7 — Samsung built-in TV browser support

Some older Samsung Tizen built-in browsers use Chromium versions without modern JavaScript features used by the dashboard. When this happens, the TV may display the Digitaloxide header and a blank page, while Admin shows **Dashboard warning: Script error**.

Digitaloxide Home now includes a **compiled compatibility build**. During the Dokploy dashboard Docker build, Node and Babel transform the latest dashboard JavaScript into an ES5 version and bundle additional browser polyfills. The public site checks the browser on startup: Samsung/Tizen or browsers lacking required language APIs get the compatibility build automatically. Other browsers continue using the standard dashboard. This is the **same dashboard and data**, not a separate theme or a limited demo.

The independently running display heartbeat continues to report the TV Online while the dashboard loads, and clears previously reported startup warnings after widgets render successfully. If the compatibility build cannot start, an on-screen banner explains that the TV browser could not initialize rather than leaving a mysterious blank display.

**Deploy both services:** Rebuild the **dashboard** service from source so the Dockerfile generates `app.compat.js`, `compat-polyfills.js`, `compat-fetch.js` and `compat-abort.js`, then redeploy the `calendar` service too if it has not been updated since the Samsung heartbeat fix. The site footer should show **v3.7**. Do not delete the encrypted `calendar_data` volume or remove your paired TV.

If the built-in browser continues showing a blank page, first try reloading/clearing its browser cache. If it displays a startup warning after 9 seconds, photograph the warning; the message distinguishes missing compatibility assets from a script startup failure. No need to re-pair an already Online TV.

## v3.8 — 1920 × 1080 Living Room TV layout and browser wake option

**Updated by the unified five-box layout:** the old Standard, TV Optimized and Minimal browser layouts are replaced by a single viewport-responsive dashboard with four main cards and a full-width stocks/facts box. Manage the widgets in **Admin → Widgets & layout** or **Dashboard Profile Studio**. The old layout mode fields remain accepted for existing native clients and stored devices. **Reduce margins & spacing**, **Keep browser awake**, wall mode, clock-only mode and header visibility remain per-display preferences. Existing paired displays do not need to re-pair.

### Samsung built-in browser screensaver

**Keep browser awake** requests the browser's standard Screen Wake Lock API when available and renews the request when the page regains visibility. This option is off by default, and Samsung's built-in browser may not support the API. It **cannot override the TV's hardware screensaver, OLED panel protection, or auto power-off**.

To adjust those, consult the Samsung TV's **Settings → All Settings → General & Privacy → Power and Energy Saving** or the model's **Auto Protection Time** options. Some Samsung models prohibit disabling screen protection. Do not use simulated mouse movements or hidden audio to bypass panel protection.

### Deployment

Rebuild the **dashboard** and **calendar** services from the latest `main` branch. The dashboard footer and Admin Portal should display **v3.8**. Your paired TV and existing encrypted `calendar_data` volume are preserved. No additional permissions or external services are required.

## v3.9 — Restored Calendar Connect in Admin and TV button controls

**Admin → Calendars** restores the server's existing Calendar Connect management in the remote Admin Portal: Apple iCloud (app-specific password), Google Calendar, and Microsoft Outlook / Microsoft 365 accounts, per-account calendar selection, OAuth app configuration, refresh status, and optional disconnection. The original encrypted credentials remain in `calendar_data` and are not migrated, exported, or reset by this change. The Calendar tile in the dashboard remains controlled independently under **Widgets & layout** for the selected master or individual TV.

Calendar accounts and enabled calendars are **global** to the server's read-only calendar feed; choosing an individual TV in the dashboard destination dropdown does not change or expose account credentials. Paired TVs can read the approved calendar event feed but cannot manage accounts. Google/Microsoft OAuth flows started from Admin return to `/admin?calendar=connected`, which now opens the Calendars tab.

In **Admin → Connected displays → [TV]**, three new switches let you separately show or hide **Night**, **Fullscreen**, and **Settings** header buttons on that TV. All are shown by default for compatibility. Turning one off hides only its header button on that paired display; other displays and the desktop browser stay unchanged. Saving the display triggers its normal polling update without resetting its dashboard or re-pairing.

To activate, rebuild/redeploy both `dashboard` and `calendar` from the latest `main` branch. Admin and dashboard footer report **v3.9**. Retain your existing encrypted data volume.

## v4.1 display controls

Connected displays shows total, online and offline counts, search, status/platform filters, sorting, and inline profile assignment. Select multiple displays to assign one profile; a gear opens device-specific controls. Assigning a different profile replaces existing custom dashboard settings but preserves explicitly configured per-display colors.

To enable profile switching on a paired browser, open its gear, enable **Allow this screen to change its own profile**, optionally restrict the available profiles, and save. A Profile button appears when the display next syncs. The device token can only change its own assignment, and only to profiles permitted by its account owner. Switching is saved on the server. Existing native apps continue to use their assigned profile but do not yet have the local switcher.

## v4.3 — Admin Portal refinement

- **Dashboard Profiles → Layout:** select the full-width fifth card from the card selector or click it in the preview. Choose Stocks, Random facts or both, rotation timing and height. Four-card mode hides card five without clearing its saved settings. The native four-slot array and existing bottom-strip fields are unchanged.
- **Dashboard Profiles → Appearance:** edit the greeting, light/dark preference, branding and palette. **Widgets → Clock card** contains the clock format and information boxes. The former General link opens Appearance.
- Choose **Default Dashboard**, a named profile, or an **Individual display override** in the destination selector. Saving an override on an assigned display requires confirmation because it intentionally replaces that display's assignment. Device-only wall mode/night clock and button controls remain under Connected displays.
- **Smart Takeover:** full-screen priority, live sports, Plex playback, cinema & artwork and playback information are collapsible sections; irrelevant controls are hidden without clearing their values.

This update does not change the native application configuration schema, pairing, account isolation, or server-side Plex integration. Keep the existing persistent volume. No native Apple TV or iPad rebuild is required for the restored editor.

## v4.4 — Profile-specific News Center

1. In Dashboard Profiles, choose the destination (Default Dashboard, a saved profile, or an individual display).
2. In **Layout**, add **News** to any of the four browser cards, or select News or a combination of Stocks, Random facts and News in the full-width fifth card.
3. In **Widgets → News**, select one or more news categories. Choose **Use weather location — local news only** for automatic ZIP-based news, or select any combination of categories. With no override, Local news searches the saved weather ZIP and its selected city/state (city only if no ZIP exists). You can still override this location or enter keywords for Custom topics. Local relevance is based on RSS search results, not an exact geographic radius.
4. Choose a headline, list or scrolling ticker style, headline rotation, refresh frequency, headline age, category ordering and publisher/time labels. The compact fifth card uses one headline at a time. Preview the draft and save it, then assign the profile as usual.

The server fetches only Google News RSS over a fixed HTTPS origin and returns attributed headlines and safe links (no article scraping). Local location and custom search keywords are sent to Google News; avoid private information. Feed availability depends on the upstream service. The feed is cached in memory per tenant, with bounded requests, duplicate removal, age filtering and temporary stale-data fallback.

News is opt-in and does not trigger a takeover. Existing defaults, paired-display credentials, profile assignments, Plex integration, and the native four-slot and bottom-strip fields are unchanged. The current native iPad and Apple TV apps continue to receive their prior compatible content; native news rendering needs a separate app update. Arbitrary RSS URLs, article pictures/summaries and breaking-news notifications are not included in this release.

Redeploy both the dashboard and calendar services from the same commit. Keep the existing calendar data volume.

### v4.4.1 — Weather sizing and local news
Today’s Weather now measures its complete natural content before sizing the card. The full-width metric row and any active alerts are included in the measurement, so shorter desktop and TV windows do not crop the location or overlap the high/low temperature with the metrics. Small windows retain natural scrolling. Local News follows the saved weather location on web and News-capable native devices without a separate ZIP entry.

### v4.4.2 — Full-width weather resizing
Today’s Weather no longer uses a CSS transform to fit the card. Its layout always occupies the real available width, with three equal full-width insight columns; the text and spacing resize to fit the actual card height and width. This avoids the left-aligned, compressed weather content seen in Safari after shrinking the window.
The full-width Random Facts face now uses centered, substantially larger text with font sizing measured against the available strip height. Long facts wrap instead of clipping; narrow/short scrolling displays retain readable text. The fifth-card rotation and stock/news presentation are unchanged.

## v4.5 — Unified Admin Portal

- **Dashboard Profiles → Widgets** is the single widget manager for the selected destination. Choose a widget to edit its settings; badges show whether it is in the current layout or enabled for takeover. Weather (city/ZIP, units and native weather rotation), Sports, Photos, Stocks, News, Clock, Calendar, MyVoyageBoard, Birthdays & Holidays, Random facts, Now Playing, Home Energy and Services links are available here. Layout continues to determine which cards are shown, including the full-width fifth card. Smart Experience and Smart Takeover remain separate.
- **Connected Services** is one account-scoped navigation item with Plex & webhooks, Calendars and MyVoyageBoard management cards. Existing Plex webhook URLs, media-server/TMDB artwork settings, calendar OAuth and account selections are retained. MyVoyageBoard's existing read-only connector is configured under the web dashboard's **Settings → Connections**; the read-only token is memory-only. Its manual countdown is configured per profile. There is no new server-side MyVoyageBoard credential store.
- Save a new named profile and optionally select displays in the assignment dialog. Use **Assign later** to leave every existing assignment unchanged. Saved profiles show a compact **Manage assigned displays** button; select additional displays, or open an already-assigned display's controls to edit or change its assignment. Assignments replace custom layouts only on explicitly selected, confirmed displays; per-display color overrides are retained.
- Old Admin bookmarks such as `#settings/weather`, `#settings/sports`, `#settings/photos`, `#settings/stocks`, `#settings/calendars` and `#plex` still open their corresponding new panels. OAuth redirects from calendar providers still return to the calendar management panel.

This is an Admin-only reorganization; no new persisted schema, credential migration, data reset, or native Apple TV/iPad rebuild is required. Keep the existing `calendar_data` volume. Redeploy the dashboard service after merging; the current paired displays and native apps continue using their existing API contracts.

## v4.5.1 — Optional card headers

Choose a destination under **Dashboard Profiles → Appearance → Card headers**:

- **All titles visible (default):** preserves existing dashboards and their heading styles.
- **Hide all headers:** removes the headings and their layout space, without hiding widget data, weather alerts, calendar reminders, market status or full-screen takeover controls.
- **Icons only:** keeps a small widget icon instead of a written title.
- **Customize individually:** select title and icon, title only, icon only, or hidden for each widget. Choices follow the content when a card rotates, including Today’s Weather / 7-Day Forecast and the stocks, facts and news fifth-card faces. Switching modes retains individual choices.

**Use recommended minimal headers** hides Clock, Today’s Weather, Photos and Now Playing headings, keeps Market Watch and Did You Know as text, and leaves other widget headings visible. Review the layout map or open the live preview, then save the selected destination. Default Dashboard, named profiles and individual display overrides remain independent.

The two optional settings are validated by Calendar Connect and delivered through the existing dashboard settings API. All previous profiles default to visible headers without a migration. The web dashboard and paired browser displays support these options, including the existing Samsung compatibility bundle; native Apple TV and iPad apps retain their existing header appearance until a separate native update. Redeploy both the dashboard and calendar services together, keeping the existing persistent data volume.

## v4.5.2 — Unified profile settings navigation

Appearance, Smart Experience and Smart Takeover now use the same selectable settings cards as Widgets and Connected Services. Each card shows a summary of the selected dashboard's settings; select a card to edit it, then return to the group overview. Only the selected settings editor is shown. Plex artwork and playback options remain conditional on its display mode; rotation durations, sports notifications and calendar reminder options remain conditional on their respective switches. Changes stay in the same profile draft until saved.

The desktop preview and Save button remain available while editing longer settings, and smaller windows use a single-column layout. Import existing settings is now a direct, confirmed action. No changes to the persisted settings schema, account integrations, device assignments, dashboard rendering or native apps are required. Redeploy the dashboard service after merging.

## v4.6 — Smart Family Calendar foundation and calendar sign-in

Under **Connected Services → Calendars**, connect with Google or Microsoft, or
use iCloud's app-specific password. New connections discover calendars without
selecting any automatically: choose **Standard calendar**, **Smart Family
Calendar**, or **Not used**, then save. Existing selected calendars retain
their original standard behavior. Reconnecting or discovering calendars keeps
choices for unchanged IDs; ordinary/legacy calendar selections cannot
implicitly turn a family calendar into a standard one.

A Smart Family Calendar is never fetched by the standard calendar feed.
Appointments, the clock's next appointment, birthday/calendar-derived widgets
and ordinary reminders continue using that feed. Changes apply to the next
successful refresh on paired displays, including existing Apple TV/iPad apps.
Refresh displays after reclassifying previously visible calendars; an offline
display can retain data it previously downloaded. The server checks the current
calendar selections before caching a refresh result, even if a reclassification
happens mid-request. Existing encrypted data, profiles and paired-device
credentials are retained. No native rebuild is needed for the exclusion.

### One-time provider registration (system administrator only)

- Google: enable Calendar API in Google Cloud, configure OAuth consent, and
  create a **Web application** client. Register
  `https://dashboard.digitaloxide.online/api/calendar/google/callback`.
  The server requests read-only calendar list and event scopes. For external
  production users follow Google's publishing/verification rules; in external
  testing mode refresh tokens for these scopes can expire after seven days.
- Microsoft: register a **Web** app with support for personal Microsoft accounts
  and organizational accounts, and add
  `https://dashboard.digitaloxide.online/api/calendar/microsoft/callback`.
  Use delegated Microsoft Graph Calendars.Read and offline_access. Work/school
  tenant policies may require administrator consent.
- Enter the client credentials once in the corresponding administrator setup
  panel (or use the existing GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET and
  MICROSOFT_CLIENT_ID/MICROSOFT_CLIENT_SECRET environment variables). Never
  commit secrets to Git. Regular users have a single Connect with Google or
  Connect with Microsoft action. Authorization uses a session-bound state and
  PKCE, and returns to calendar purpose selection. Cancelling or a failed
  authorization does not discard an existing connection.

### Separate family feed (first development phase)

The authenticated owner can check the family feed summary in Connected
Services. The server provides `GET /api/calendar/family-calendar` for the
owner and `GET /api/calendar/dashboard-sync/family-calendar` for authorized
paired displays, separately from the existing appointment API. It includes:

- Message entries with plain-text title, description and start/end time
  (including all-day date boundaries). Entries with tracking candidates are
  excluded from the message list.
- Deduplicated package tracking candidates detected from standalone tracking
  numbers in calendar descriptions or explicit `Tracking:` lines. Recognizable
  UPS numbers receive a carrier hint; ambiguous numeric formats never claim
  a carrier unless supplied. Multiple lines are supported.
- Read-only provider data, fetched on demand and cached by owner and purpose.
  The family query covers 60 days in the past and 60 days ahead and caps the
  feed at 1,000 events; upstream provider response limits also apply.

Version 4.6 laid the groundwork for the dedicated cards added in v4.6.1; live package status, flight tracking and SMS/email intake are not included. The calendar application still requires
a date for saving an event; it is only a discovery window for tracking
candidates, not the delivery date. Live updates and a persistent shipment
registry require a future carrier integration. The message widget renders entries only between their start/end boundaries (all-day boundaries use the display’s local calendar dates). Normal appointments never use family event text.

### v4.6.1 — Household Messages and Package Tracking

1. Connect a calendar under Connected Services → Calendars and select Smart Family Calendar as its purpose.
2. In Dashboard Profiles → Layout, select either new widget for any of the four regular card positions. Existing stocks/facts/news fifth-card options stay unchanged. Keep another widget in the same rotation if you want the space to remain useful when the family feed is empty.
3. In Widgets → Household Messages / Package Tracking, enable or disable the individual **Skip when empty** options (both on by default). When disabled, empty cards show a short status instead. A slot with only skipped widgets remains allocated, without showing a setup prompt.
4. Save the profile. Assigned displays receive the per-profile settings; legacy profiles are unchanged unless explicitly edited. Build 25 or later is needed on Apple TV and iPad.

Messages are filtered by the display's current time, including start-inclusive/end-exclusive timed events and local-date all-day windows. Multiple active notes or tracking candidates rotate every 12 seconds. The private family feed is polled about once a minute when used (the API caches provider refreshes for two minutes). Disabled/empty widgets are excluded from the rotation; the account's standard calendar feed remains separate. Family cards use the normal header and card appearance settings.

Package Tracking displays recognized tracking numbers, optional carrier hints, and a notice that live status is unavailable. It does not guess the shipment carrier, delivery date or delivery state. Tracking candidates are gathered regardless of event time within the existing family-calendar query window; remove the source event to remove a package. Carrier API integration and automatic delivered-package expiry are future work. No family message or tracking data is saved in browser local storage or native preferences.

### v4.7 Game Day branding
Dashboard Profiles → Smart Takeover → Live sports: select full favorite-team colors, subtle team panels, or a neutral scoreboard. Provider logos are opt-in and should only be enabled when authorized. Missing/invalid logos use team initials; missing colors use selected-team or neutral fallback palettes. Game Day has a compact Dashboard control (Escape on web). Existing game/notification settings and assignments are unchanged.

### v4.7.2 Game Day full-screen and season records

Game Day displays each team's reported overall win–loss (and optional ties) record independently, including when the favorite team plays away. The API preserves the records from the ESPN matchup and existing standings snapshot; the paired relay sanitizes records. If unavailable, the record is omitted rather than guessed. Browser scoreboards use the available width, larger logo marks and a taller field; native build 27 adds adaptive viewport sizing, larger team marks and field artwork (subject to the existing profile opt-in). The first-down indicator, notifications, rotations and user-specific configuration remain unchanged.

### Factory Reset lock (Home OS v1.6.4+)

In Admin → Connected displays, open a Home OS display's gear, check **Lock
Factory Reset** under Device security, and select **Save device**. This
per-display policy is independent of dashboard profiles. It does not disable
Wi-Fi, normal settings, reboot, or updates, and cannot initiate a remote erase.
The root-owned Home OS reset helper requests the policy using the individual
paired display credential immediately before accepting a confirmed local reset.
An offline paired display, revoked token, or unrecognized response fails closed
until the display reconnects and Admin authorizes it. Older Home OS releases
do not enforce this setting. Unpaired displays may reset locally.

## v4.13.0 — Display health and management

Connected displays separates dashboard browser contact from native OS-agent contact. General contains the assigned profile and local profile-switching permissions. Appearance follows the assigned profile palette unless custom display colors are selected; switching back to the profile clears the overrides. Schedule retains the existing HDMI behavior and Dim Clock controls. Security contains the factory-reset policy and unpair action.

Health & Monitoring shows current telemetry and selectable 1-hour, 24-hour (default), 7-day, and 30-day graphs for temperature, memory, Wi-Fi, and free OS/shared storage. Collection starts when the updated calendar server receives its first agent poll. One observed reading per minute is retained for 24 hours; 15-minute and hourly aggregates retain 7 and 30 days respectively, including minima and maxima. Missing contact is not a zero reading. Update and recovery records, observed reboots, connectivity transitions and health alerts appear on the time axis and activity timeline. Contact-loss events indicate lost communication, not proof of shutdown. Events are bounded to 3,000 per device; samples are bounded by retention and saved in the existing encrypted database periodically (up to five minutes between history-only writes). No pre-deployment history is fabricated.

Software Updates shows signed update status, A/B slots, and phase-specific progress (including MiB when reported); the existing command authentication, maintenance restrictions, trial promotion and rollback behavior are unchanged. System Management contains other remote commands and existing reliability settings. OS-only tabs are not presented for unrelated platforms. The portal cannot infer the current visible screen mode from the agent's Dim Clock capability flag.

Deploy **both dashboard and calendar containers** together using the existing data volume. No OS image or OTA is needed for this release. Older compatible native agents continue using the existing protocol; some status fields are unavailable on older releases.


## v4.14.0 — Photo Library

- Open **Photo Library** in the Admin Portal to create albums, bulk upload images,
  set covers, reorder photos, copy/move photos, rename or delete albums.
- Uploads are resized to at most 2160 pixels on the long side and encoded as
  JPEG (up to 2 MiB). Original files are not retained. Browser-supported image
  formats can be uploaded; export HEIC as JPEG if the browser cannot decode it.
- Each household has a default 500 MiB storage quota (administrator-adjustable) and a 50-album library. The calendar
  service stores metadata in its encrypted database and encrypted photo files
  in the existing persistent /data volume. Back up the whole volume and key.
  Identical encoded photos are deduplicated within the household.
- In Connected displays → Photo Frame, select one or more uploaded albums,
  include or exclude the profile iCloud Shared Album, and optionally select
  a different set for one daily time window (including overnight windows).
  Choose random, album order or newest upload first. Existing photo frame
  schedules, overlays, screen sleep and interruption rules remain unchanged.
- Paired web dashboards download only assigned uploaded photos, using the
  immutable content ID to reuse existing cached photos. Choose a 100, 250
  or 500 MiB local cache cap and see the most recent sync report in Admin.
  A/B slots share the Chromium profile, so these caches should survive a
  normal OS update, subject to browser storage policies. After an online
  startup, cached uploaded photos can continue playing during a network
  outage. Fully offline cold boot is not supported by the native launcher.
  Browser cache eviction, clearing site data or re-pairing may require
  downloading again. iCloud retains its existing limited, optional caching.
- No native OS image or OTA is required for this release. Deploy both the
  web dashboard and calendar/API service. Native Apple apps do not yet
  support the uploaded Photo Frame albums.

### Dashboard appearance and day/night palettes (v4.14.1)

In **Connected displays → Manage → Appearance**, select the assigned profile's
palette, an independent named palette, or custom background, text, accent and
card opacity. The same 16 presets are available in Dashboard Profiles. Existing
display color overrides remain intact until appearance settings are changed.
The preview shows the selected source and warns about low text/accent contrast;
explicit individual card appearance settings continue to take precedence.
Restore profile appearance clears the independent override and disables the
palette schedule.

Enable **Day and night palettes** to switch at two distinct local times, using
the display's effective time zone. Each phase can use the selected source, the
assigned profile, or a named palette. Web dashboards apply the switch without
reloading the page and cache the configuration for offline operation. This
does not change HDMI behavior, Dim Clock, the screen schedule or photo frame.
Older native app clients retain the static background/text compatibility
values; live theme schedules and expanded palette rendering require a web
dashboard or a future native app update.

In **Health & Monitoring**, the activity timeline shows five newest events.
Expand **Show N older events** for the rest of the selected time range. Graph
markers and history retention are unchanged.

### Admin Portal polish (v4.14.2)

- Display connection and OS agent badges are grouped; General includes the assigned profile, display time zone and dashboard actions.
- A display can inherit its assigned dashboard time zone or explicitly override it. Dashboard time, inherited screen/photo schedules, and web palette schedules use the effective display zone. The existing screen- and photo-specific overrides remain intact. Native OS local preferences and Apple native apps are not reconfigured by this web release.
- Viewing distance only shows custom feet for Custom; screen diagonal is inactive in Standard; the calculated text-size estimate uses the dashboard layout formula (before profile overrides and fitting).
- Software update history shows five events and an expandable remainder. System Management puts device commands first; command/recovery histories are collapsed and retain their existing server/device reporting limits.
- Destructive commands still require confirmation and password, with factory reset in Security; password is cleared on cancellation or submission. Maintenance options are shown only when enabled.

### Calendar Mode (v4.15.0)

- **Profiles → Layout:** select **Mini Calendar** in any of the four rotating slots. Set the slot rotation interval, or choose Do not rotate for a permanent calendar. The existing Calendar agenda widget is unchanged.
- **Profiles → Widgets → Calendar:** select Month, Week or Agenda for the Mini Calendar, choose Sunday or Monday as the first weekday, and enable/disable color-coded events.
- **Connected Displays → Display preferences:** select Standard dashboard, Full-screen calendar, Rotate dashboard and calendar, or Calendar + dashboard. Choose the default view, rotation duration and optional Calendar header button, then Save device. Changes apply at the next display heartbeat.
- On a touchscreen or using browser keyboard navigation, open Calendar from the header or Mini Calendar, navigate up to twelve months in either direction, choose a view, or select a day to see its events. Return to Dashboard or press Escape. In rotation mode the selected face rotates automatically; active Sports/Plex, photo frame, reminders, chores, pairing and screen sleep take precedence.
- The hybrid view includes the calendar alongside the current clock, date, weather and next events. Events respect the assigned display time zone and existing selected calendar accounts. Month reads are authenticated and tenant-scoped; calendars designated for household messages/packages remain excluded. Existing provider connections need no migration or reconnection. Special dates follow the existing household feed and US holiday profile preference.
- Calendar Mode and Mini Calendar currently run on web, Samsung browsers and Home OS. Older native Apple apps retain their existing compatible slots and agenda; native calendar presentation requires a separate app update.

### Adaptive Stock Watch and Mini Calendar (v4.15.1)

Under **Profiles → Widgets → Stocks**, choose Automatic (default), Large (up to two), Balanced (up to three) or Compact (up to four). The full-width fifth card measures available space and uses each display's viewing distance/text scale to decide how many quotes fit. If details need more space, it reduces the number of quotes before fitting text; it does not remove selected details. Use timed rotation (5–60 seconds) and individually select company logo/name/symbol, price, dollar and percentage change, open, previous close, daily and 52-week ranges, intraday chart, market status and last updated time. Select All and Essential Only presets are optional shortcuts. Existing symbols and selected detail toggles remain; the old scroll/detailed/compact style is replaced by the adaptive layout. 52-week ranges depend on source metadata and unavailable figures show a dash. The regular stock card retains its own settings.

The Mini Calendar uses larger date numerals, stronger month heading, larger color-coded event indicators and the blue today highlight. This is a web dashboard and calendar service update, not a Home OS OTA.

### Inline logo and full-width Stock Watch (v4.15.2)

The fifth-card stock ticker no longer reserves a separate Market Watch column. The issuer logo sits next to the price, the selected trading statistics and graph share the full width, and the optional market status and quote timestamp sit inline below. The ticker measures the content of all quotes and grows the font to fit the allocated width and height after choosing an adaptive page density. All existing per-field choices and layouts remain. Turn off Company name and Stock symbol while leaving Company logos on for a logo-only identity; a missing or failed logo falls back to the symbol. Explicitly turning logos off suppresses this fallback. No Home OS OTA is needed.

### Per-account Photo Library quotas (v4.15.3)

Users & invitations → Accounts → Photo storage displays current unique uploaded JPEG usage and lets system administrators choose Default (500 MiB), a custom MiB limit, or Unlimited. The upgrade sets the original administrator account (stable ID `admin`, normally `asis85`) to Unlimited once; future settings persist. Invitations can carry the same quota and apply it to the new account upon registration. Existing invitations and standard accounts without an override retain 500 MiB.

The server enforces the effective quota against stored unique compressed JPEG bytes; duplicate album references do not consume additional space. Reducing limits never deletes existing photos; deletes free bytes when the last reference is removed. Unlimited removes the account byte and former 1,000-photo count cap, not the physical disk limit. All accounts retain the 2 MiB/2160 px per-JPEG and 50-album limits; the separate per-display offline cache limits are unchanged.

### Random Facts rotation (v4.15.4)

The fifth-card Random Facts widget retains a bounded, deduplicated public trivia pool instead of cycling through four facts for 30 minutes. The calendar service accumulates up to 192 unique provider facts, supplements them with 72 built-in facts, and coalesces at most eight upstream requests per five-minute refresh. Provider failures preserve the pool and are subject to the same retry interval. The display checks for updates every five minutes and remembers up to 320 available facts and the last 512 fact keys locally. Unseen facts are chosen first, then the least-recently-shown fact; layout redraws and data refreshes do not advance an existing fact. An offline display can use the cached pool or a 12-fact local starter set. Profile previews never write the public trivia cache. The existing fifth-card rotation duration is unchanged.

### Dashboard title and subtitle colors (v4.15.5)

In Dashboard Profiles → Appearance → Branding & theme, turn on Custom title color or Custom subtitle color to choose independent header colors. Each override follows the dashboard profile (or Default Dashboard / individual display configuration), including draft previews and paired web/Home OS displays. Uncheck either custom color to inherit its usual palette treatment; with neither override, the Digitaloxide wordmark retains its two-tone design. Reset branding restores the default title, subtitle, visibility and palette-based colors without changing the selected dashboard palette. The editor warns if a chosen custom color has poor contrast against the profile's background; separate device palette/schedule overrides can change that background.

### OS partition status in Health & Monitoring (v4.15.6)

Connected displays → Health & Monitoring shows two slot cards with reported OS versions and active/default/trial/standby status. A trial highlights the active slot separately from the default rollback slot. Offline cards show explicitly last-reported status without live highlighting; missing versions remain Unknown, incomplete slots remain Incomplete. Software Updates retains its existing full slot details and update controls. This is a portal-only display change; the existing native telemetry and updater are unchanged.

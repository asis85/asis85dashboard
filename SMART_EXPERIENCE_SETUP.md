# Digitaloxide Home v3.4 — Smart Experience

This release adds three **optional** visual experiences to the existing Digitaloxide wall dashboard. No new services, Docker volume, or API credentials are required.

## Enable them remotely

1. Redeploy the complete Dokploy Compose project (the `dashboard` and `calendar` services).
2. Open **https://dashboard.digitaloxide.online/admin** and sign in as the administrator.
3. Select **Smart Experience**.
4. Choose any combination of **Living backgrounds**, **Good Morning briefing**, and **Game Day takeover**. You may also choose **Reduce animations** and a morning briefing duration of 30, 45 or 60 seconds.
5. Select **Save changes to all screens**. Paired TVs receive the shared settings through the existing ~15-second synchronization checks.
6. You can also configure the same options locally under **Dashboard → Settings → Smart Experience**, provided you're signed in as an administrator.

All three enhancements are off by default so upgrades do not unexpectedly change an unattended TV. Existing widget order, widget sizes, photo slideshow, NFL/MLB selections, and personal account connections are retained. `Fit to Screen` and the device's remotely managed Clock-only Mode continue to function separately.

## 1. Living backgrounds

When enabled, the backdrop changes subtly with local time and Open-Meteo weather conditions:
- **Morning:** golden-blue sunrise tone
- **Day:** brighter ocean-blue lighting
- **Evening:** lavender-blue twilight
- **Night:** deep blue ambient lighting
- **Rain/storm/snow:** cool weather-responsive gradients

No background photos or third-party images are downloaded. A slow CSS-only ambient gradient animates behind the cards without repainting their content. It uses the dashboard's current weather feed (no added API keys). Motion stops if **Reduce animations** is enabled or the operating system requests reduced motion.

## 2. Good Morning briefing

The first time a particular screen is active between **5:00 AM and 11:00 AM**, it displays a fullscreen morning summary for a configurable **30, 45 or 60 seconds**.

The summary is drawn from already-loaded dashboard data:
- Local forecast, today's high and likelihood of rain, when known
- Today's connected or imported calendar events
- Your favorite selected teams when games are live or coming within ~36 hours
- Your next manually configured or connected voyage, when it has a valid future date

The panel dismisses itself automatically or when **Continue to dashboard** is clicked. A per-device local flag ensures the briefing does not reappear every time the photo slideshow changes or the page refreshes on the same calendar day. The briefing is skipped while settings are open, during TV pairing, while the screen is hidden, or in remote Clock-only Mode.

If a device does not load the dashboard during the configured morning window, its briefing is simply skipped that day. This is a browser display experience, not a push notification or scheduled wake command.

## 3. Game Day takeover

When **Game Day takeover** is enabled and either selected NFL or MLB team is actively playing, a high-contrast, fullscreen live scoreboard appears. It shows:
- League and selected team
- Both opponents and their reported scores
- Available quarter/clock or inning/game status

The overlay uses the existing ESPN data and **only appears for confirmed live games**. It cannot fabricate a score. The game overlay is refreshed after data checks, generally every minute when a game is live, and the underlying dashboard stays running. When the game finishes, the overlay disappears. **Return to dashboard** dismisses the takeover for the rest of that specific game.

Game Day uses existing unofficial public ESPN feeds, which may be delayed or unavailable. It does not attempt to turn the TV on or off.

## What does not change

- The existing iCloud Photo tile continues rotating independently; neither scene reconstructs the photo element.
- Shared Dashboard Sync remains authoritative for master settings and device pairing.
- Existing NFL/MLB automatic offseason detection remains active.
- The admin portal and read-only wall-screen permissions are unchanged.
- No full-page refresh is necessary to transition the optional overlays.

## Troubleshooting

- **No change after saving:** Verify the footer displays v3.4, both Compose services were rebuilt, and the screen is paired to Shared Dashboard Sync.
- **Background is subtle:** This is intentional to protect text readability. Try the dashboard in dark mode.
- **No Morning briefing:** It only appears once per screen per morning (5–11 AM) and is off by default.
- **No Game Day takeover:** A selected NFL or MLB team must be **live**, and the live score must be reachable from the data source.
- **The overlay shouldn't show:** Switch the feature off in Admin → Smart Experience. The change reaches paired screens automatically.
- **Animations are distracting:** Turn on **Reduce animations**.

## Clock information and hands-free reminders

In Admin → Dashboard Profiles, open **Clock card** to choose either or both information boxes: next calendar event, voyage countdown, or next birthday/holiday. Leave both as None for a centered clock only. The boxes use the account's existing calendar and voyage connections.

In **Briefing & calendar reminders**, enable reminders for the profile and select the lead time (5–60 minutes), display duration (10–60 seconds), and full-screen or banner appearance. Reminders are off until enabled; the default configuration is 30 minutes before the event for 15 seconds, with no sound or all-day events. An optional second alert fires five minutes before a timed event. If enabled, all-day events are eligible from 8–9 AM in the display's local time. Each occurrence is remembered on the display so refreshing does not replay it. Reminders use calendar data already loaded by that screen; newly added events must sync before they can be shown. They aren't shown in draft previews, night clock mode, or during an active live-game takeover or morning briefing. Sound depends on the browser's audio autoplay policy.

The morning briefing on paired/hands-free browser displays now has a countdown and returns automatically. Interactive browsers can still dismiss it early. Native Apple TV behavior and its existing card selections are unchanged. Save the profile and assign it to the desired display; redeploy both dashboard and calendar services to make the new settings available.

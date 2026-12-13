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

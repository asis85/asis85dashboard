# Digitaloxide Home v2.5 — Shared Dashboard Sync

Shared settings are stored server-side, encrypted with the existing `calendar_data` Docker volume. No new service, database, port, or Dokploy environment variable is required.

## Activate from your main computer

1. Redeploy **the entire Dokploy Compose project** (both `dashboard` and `calendar` services).
2. Refresh https://dashboard.digitaloxide.online and confirm the footer shows **v2.5**.
3. On your main computer, sign in through **Settings → Calendars** using your existing Calendar Connect password. This unlocks administrator access. If already signed in, the dashboard should detect the session automatically.
4. Open **Settings → Dashboard Sync** (or the synchronization indicator next to Fit to Screen).
5. Click **Publish this dashboard as master**. The layout saved in *this browser* becomes the shared dashboard. Publishing is intentionally manual the first time, so another device cannot overwrite your carefully configured layout.
6. Once published, changes from an authenticated administrator screen save to the server automatically.

## Connect a wall display, tablet, or second computer

1. On the administrator screen, open **Settings → Dashboard Sync**.
2. Click **Create display key** and **Copy display key**. The 64-character key is shown only when created; keep it private.
3. Open the dashboard on your wall screen in a separate browser/device.
4. Open **Settings → Dashboard Sync**, paste the key, and click **Connect this display**.
5. The shared settings download to the screen. It updates approximately every 15 seconds without page navigation. Weather, photos, NFL, stocks, and time-based cards continue refreshing independently.
6. Each screen can choose its own **Fit to Screen** and **Display-only mode** under **Settings → General**.

The paired wall screen has read-only access to the shared dashboard, live connected calendar events, and a limited EcoFlow summary. It cannot change the master layout or see OAuth tokens, iCloud app-specific passwords, or EcoFlow developer keys.

## Where your information lives

- Shared settings: encrypted server file in the existing persistent `calendar_data` volume.
- Calendar and EcoFlow account secrets: remain server-side, separate from shared settings.
- Wall pairing key: stored only on the paired device, in its browser's local storage; the server stores a SHA-256 hash.
- Local fallback: each browser keeps its last-known dashboard settings so the display continues when the server is temporarily offline.
- Device-specific preferences: **Fit to Screen** and **Display-only mode** remain different on each device.
- Sync conflict prevention: a server revision check avoids silently overwriting another administrator's changes.

## Changing or revoking wall access

**Settings → Dashboard Sync → Replace display key** invalidates the previous key on every paired screen. **Revoke display key** disables paired display access altogether until a new key is created and entered. A paired screen can also select **Disconnect this display**.

Anyone with the read-only display key can view your shared dashboard, including the shared photo album link and displayed calendar information, so do not publish the key online or include it in screenshots.

## Updating the master settings

The main computer automatically saves changes once the shared dashboard has been published. If two administrator screens edit at once, the system reports a conflict rather than overwriting changes silently. Use **Load server layout** to use the newest saved version, or explicitly choose **Replace server layout with this screen** to overwrite it.

## Troubleshooting

- **Local only**: You have not signed in as the administrator or paired the display. Your previous local dashboard still works.
- **Shared · Admin**: This browser is authenticated through Calendar Connect and can publish/update server settings.
- **Shared · Display**: This browser is paired read-only and receives the shared configuration.
- **Offline · Local**: The browser keeps its most recently downloaded local settings.
- **Server sync unavailable**: Check the `calendar` service logs in Dokploy and ensure the Compose redeploy included the backend.

The Shared Dashboard Sync changes do not require replacing or deleting existing Docker volumes or re-entering connected service credentials.

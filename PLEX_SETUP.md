# Plex webhooks and dashboard profiles

## Connect Plex

1. Sign in to Digitaloxide Home Admin and open **Connected services → Plex & webhooks**.
2. Generate the webhook URL. Copy it immediately; Digitaloxide stores only a hash of the URL secret.
3. In Plex, open the account's Webhooks settings and add this URL. Plex webhooks require a Plex Pass and a compatible Plex Media Server. The server must be able to reach the HTTPS dashboard URL.
4. Start playback of a movie or TV episode. Refresh the integration page to see recent events and playback.
5. Go to **Dashboard Profiles**, choose the Default Dashboard or a named profile, and open **Smart Takeover**. Choose Off, Now Playing card, Smart card takeover, or Full-screen. In card mode select Now Playing in the Layout tab; in takeover mode select the position to replace. Optionally filter by the Plex account or player name/UUID as shown in webhook metadata. Save and assign the profile.

Smart card takeover restores the original layout after a matching stop event. Full screen can be dismissed; calendar reminders and other existing higher-priority dashboard overlays take precedence. Paused playback is shown unless disabled. If Plex does not deliver a stop event, stale paused sessions expire after two hours and playing sessions after eight hours. Playback state is cleared when the calendar service restarts, the webhook is revoked, or the URL is regenerated. Webhooks do not supply continuous playback-position updates. Artwork is displayed only when Plex supplies a supported JPEG thumbnail; no Plex credentials or external artwork URLs are required.

The full webhook URL is a secret; do not share it in screenshots, logs, or public repositories. Rotate it if exposed, and update Plex with the new URL. Webhook data and history are account-local; only playback matching the display's effective profile is sent to an authenticated account or paired display.

## Unified profile editor

The former Widgets & layout route now opens **Dashboard Profiles → Default Dashboard**. This edits the existing inherited master settings rather than creating a duplicate profile. Existing named profiles, per-device custom layouts and pairings are preserved. Layout, appearance, widget options, smart takeover and display assignment are organized within the same builder.

This release covers the web dashboard, browser TVs and the live dashboard preview. Native Apple TV/iPad applications require a separate client update to render Plex playback.

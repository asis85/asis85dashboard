# Plex webhooks and dashboard profiles

## Connect Plex

1. Sign in to Digitaloxide Home Admin and open **Connected services → Plex & webhooks**.
2. Generate the webhook URL. Copy it immediately; Digitaloxide stores only a hash of the URL secret.
3. In Plex, open the account's Webhooks settings and add this URL. Plex webhooks require a Plex Pass and a compatible Plex Media Server. The server must be able to reach the HTTPS dashboard URL.
4. Start playback of a movie or TV episode. Refresh the integration page to see recent events and playback.
5. Go to **Dashboard Profiles**, choose the Default Dashboard or a named profile, and open **Smart Takeover**. Choose Off, Now Playing card, Smart card takeover, or Full-screen. In card mode select Now Playing in the Layout tab; in takeover mode select the position to replace. Optionally filter by the Plex account or player name/UUID as shown in webhook metadata. Save and assign the profile.

Smart card takeover restores the original layout after a matching stop event. Full screen can be dismissed; calendar reminders and other existing higher-priority dashboard overlays take precedence. Paused playback is shown unless disabled. If Plex does not deliver a stop event, stale paused sessions expire after two hours and playing sessions after eight hours. Playback state is cleared when the calendar service restarts, the webhook is revoked, or the URL is regenerated. Webhooks can include a JPEG or PNG thumbnail and playback position, but do not reliably include both. Without a server connection Digitaloxide estimates progress from reported positions, and hides timing when no position is available.

## Optional artwork and live timing

In **Connected services → Plex & webhooks**, enter your Plex server's public HTTPS origin (port 443 or 32400, valid certificate) and Plex token, then save the connection. The server must be reachable from Digitaloxide's calendar service; private LAN addresses are not accepted. See [Plex token instructions](https://support.plex.tv/articles/204059436-finding-an-authentication-token-x-plex-token/). Do not paste tokens into chat or screenshots. Tokens are stored encrypted and not returned to the browser.

Digitaloxide matches active sessions against the webhook's server, account, player and media identifiers. The connected server provides current duration and position, including seeks, and movie/series/season/episode artwork where available. Artwork is resized and cached in memory; unavailable artwork falls back to the webhook thumbnail. When disconnected, playback uses webhook information, which may be estimated. The displayed finish time is an estimate and is hidden while paused.

An optional TMDB API read-access token enables a fallback for missing art. This sends the movie or series title (and movie year when available) to TMDB; ambiguous matches are skipped. Enable only if you want this external lookup. See [TMDB developer information](https://developer.themoviedb.org/docs/getting-started). This product uses the TMDB API but is not endorsed or certified by TMDB.

In each profile's **Smart Takeover** settings, choose the artwork source, TV artwork type, poster and backdrop visibility, cinematic dimming, progress and finish-time visibility. Card mode uses a poster beside the metadata; full screen uses a dimmed backdrop with a poster, status, and progress. Unavailable images are not fabricated.

The full webhook URL is a secret; do not share it in screenshots, logs, or public repositories. Rotate it if exposed, and update Plex with the new URL. Webhook data and history are account-local; only playback matching the display's effective profile is sent to an authenticated account or paired display.

## Unified profile editor

The former Widgets & layout route now opens **Dashboard Profiles → Default Dashboard**. This edits the existing inherited master settings rather than creating a duplicate profile. Existing named profiles, per-device custom layouts and pairings are preserved. Layout, appearance, widget options, smart takeover and display assignment are organized within the same builder.

This release covers the web dashboard, browser TVs and the live dashboard preview. Native Apple TV/iPad applications require a separate client update to render Plex playback.

## Troubleshooting missing posters after an update

Keep the existing webhook URL. The encrypted calendar database stores its hash and artwork provider credentials across restarts when the same /data volume and encryption key are mounted. Artwork and playback caches are in memory. After a redeploy, start or resume playback to send a fresh webhook. In Plex & webhooks check the configured server and poster/backdrop availability. A configured authenticated Plex connection can recover images from library metadata if the thumbnail was missing from the webhook or the active session is temporarily unavailable. The server ID must match the configured Plex server. For partial artwork (poster but no backdrop), missing images are retried; oversized transcodes are retried at a smaller resolution. In Dashboard Profiles → Smart Takeover verify artwork source is Auto or Plex and poster/backdrop visibility is enabled. Do not regenerate the webhook merely because the artwork is missing.

## Smart Takeover and sports notifications (v4.2)

Open Dashboard Profiles → Smart Takeover. Enable Game Day and full-screen Plex to allow both experiences. Set full-screen priority to Plex, sports, first active, timed rotation, or Plex with sports notifications. Timed rotation defaults to 60 seconds of Plex and 30 seconds per live game. Calendar reminders suspend the rotation; when the reminder closes the active experience resumes. Dismissing a game or movie excludes it until its playback session ends. Existing profiles default to Plex priority.

Sports notifications are independent of the layout and use the selected NFL and MLB teams. Enable them separately or select notifications-only priority. Choose the event categories, display duration, position and optional chime. Alerts require an observed new score or state transition: existing scores on startup do not trigger a notification. Exact play labels require matching provider play data; otherwise a generic scoring notification may be used. Polling delays or incomplete upstream data can miss individual plays; this is not an official real-time scoring feed. The webhook configuration and artwork settings are not changed by this release.

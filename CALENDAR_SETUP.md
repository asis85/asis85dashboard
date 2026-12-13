# Digitaloxide Home — automatic calendar sync

Calendar Connect is configured inside **Dashboard → Settings → Calendars**. You no longer need to provide Google/Microsoft credentials or a separate calendar password in Dokploy environment variables.

## First-time setup (one time only)

1. **Deploy** the latest `main` branch in Dokploy. The Compose project creates the private `calendar` service alongside your `dashboard` service.
2. Open the **calendar service Logs** in Dokploy (not the dashboard/Nginx logs). Find the line `DIGITALOXIDE CALENDAR FIRST SETUP CODE:`.
3. Open **https://dashboard.digitaloxide.online → Settings → Calendars**.
4. Enter the one-time code and create a private Calendar Connect password of at least 16 characters. Choose **Save and activate Calendar Connect**.
5. Calendar Connect will sign in and remember your authorization in a secure, HttpOnly cookie for up to 30 days. Reenter your private password when prompted after the session expires.

**Security:** The setup code is printed in your private Dokploy container logs on first launch. Do not share or publish it. Once initial setup succeeds the code cannot be reused. If you don't see a setup code in the logs, check `https://dashboard.digitaloxide.online/api/calendar/status`: `needsSetup: false` means the service already has a calendar password or an existing environment-provided password. You can unlock directly instead.

## Google Calendar

1. In [Google Cloud Console](https://console.cloud.google.com/), enable the **Google Calendar API**, configure the OAuth consent screen and create OAuth credentials for a **Web application**.
2. Set this exact redirect URI:
   `https://dashboard.digitaloxide.online/api/calendar/google/callback`.
3. In Dashboard → Settings → Calendars, expand **Configure Google Calendar OAuth application**, paste **client ID** and **client secret**, and select **Save OAuth credentials**.
4. Select **Connect Google Calendar**, approve read-only access, and choose the calendars you want to display.
5. Your client credentials are stored in the private persistent calendar volume, not in GitHub or browser localStorage.

Scopes: read-only `calendar.events.readonly` and `calendar.calendarlist.readonly`. Some Google OAuth apps in External Testing mode have limited refresh token lifetimes; if access expires, reconnect.

## Microsoft Outlook / Microsoft 365

1. In [Microsoft Entra](https://entra.microsoft.com/) create an **App registration** for a Web application. Include organizational and personal Microsoft accounts if desired.
2. Add the redirect URI:
   `https://dashboard.digitaloxide.online/api/calendar/microsoft/callback`.
3. Grant the delegated Microsoft Graph `Calendars.Read` permission. Microsoft 365 organizational policy may require admin consent.
4. Create a client secret and copy the **secret value** (not its ID).
5. In Dashboard → Settings → Calendars, expand **Configure Outlook / Microsoft 365 OAuth application**, paste the app's **client ID** and **secret**, click **Save OAuth credentials**, then **Connect Outlook**.
6. Select which calendars to display.

Only calendar-read and offline access are requested; the app does not access Gmail, Outlook email messages, or send calendar updates.

## Apple iCloud Calendar

1. In [Apple Account](https://account.apple.com/) create an **app-specific password** for the calendar client, if supported for your account.
2. In Dashboard → Settings → Calendars, enter your Apple Account email and the **app-specific password**, then select **Connect iCloud**.
3. Choose iCloud calendars to display.

**Never use your normal Apple Account password.** iCloud uses CalDAV, not Google/Microsoft OAuth. Some accounts or calendar features may require additional compatibility testing.

## Privacy and deployment

The service is single-household / single-owner and is **not a multi-user system**.

- Your Dokploy domain remains `dashboard.digitaloxide.online`, routed to Compose service **dashboard** on port **80**.
- The internal Compose service **calendar** listens on **3001** and should **not** be assigned a public domain.
- Connected accounts and configuration are saved encrypted in the persistent Docker volume `calendar_data`; a generated encryption key is also stored in this volume. This protects against casual disclosure but not compromise of the host or volume itself. **Do not delete the volume**, or your saved connections will be lost.
- The Calendar Connect password is stored as a salted scrypt hash, not plaintext.
- Calendar Connect uses HTTPS origin checks, encrypted connection storage and a signed HttpOnly secure cookie.
- Event titles and details may appear on the main dashboard, which is not yet protected by a separate login. If only trusted people should see your calendars, add a gate to the full dashboard domain (e.g. a private VPN or reverse-proxy access control).
- The Calendar widget refreshes every five minutes **while open**; it does not deliver background notifications.
- For a different domain, configure `PUBLIC_URL` in Dokploy to that HTTPS origin and update each provider callback.

## Troubleshooting

**Service unavailable** — redeploy the latest GitHub commit in Dokploy and check the `calendar` service container logs. `/api/calendar/status` should return JSON.

**Initial setup code missing** — look in `calendar` logs shortly after container startup. The code is generated on first launch and disappears once a password is saved.

**OAuth credentials required** — the provider developer portals still require creating an OAuth app; you now paste those credentials into Settings and save them.

**502 Bad Gateway** — verify Dokploy routes the domain to service `dashboard` on port **80**, and both Compose services are running.

**New version not displayed** — redeploy latest `main`, then hard-refresh your browser.

**Google or Microsoft access expired** — reconnect the account in Settings.

## Reference APIs

- Google OAuth: https://developers.google.com/identity/protocols/oauth2/web-server
- Google Calendar events: https://developers.google.com/workspace/calendar/api/v3/reference/events/list
- Microsoft OAuth: https://learn.microsoft.com/en-us/graph/auth-v2-user
- Microsoft Graph calendarView: https://learn.microsoft.com/en-us/graph/api/user-list-calendarview
- Apple app-specific passwords: https://support.apple.com/en-us/102654

# Digitaloxide Home — Automatic Calendar Connect

This repository now includes a **private read-only calendar backend** for the Digitaloxide Dashboard at https://dashboard.digitaloxide.online.

## What is implemented
- Google Calendar OAuth authorization and token refresh, calendar list and upcoming event retrieval.
- Microsoft Outlook.com / Microsoft 365 OAuth and Microsoft Graph calendarView retrieval.
- iCloud Calendar CalDAV with a **dedicated Apple app-specific password**, stored encrypted.
- Select the calendars to show, and disconnect individual providers.
- Private calendar sign-in using a separate dashboard Calendar Connect password.
- Upcoming calendar events displayed in the Home dashboard; refresh every five minutes while the page is open.
- Provider token and iCloud credential storage encrypted using AES-256-GCM in a Docker volume.

**Not implemented:** automatic push updates while the website is closed, recurring-event exception edits in iCloud, full calendar management/write access, multi-user accounts, and Apple Music / EcoFlow integrations. Do not expose the Calendar Connect password.

## 1. Dokploy deployment

Your existing Dokploy Compose application should stay on repository `asis85/asis85dashboard`, branch `main`.

The Compose file runs:
- `dashboard`: Nginx, externally exposed by Dokploy/Traefik on **container port 80**;
- `calendar`: private Node.js service, **internal port 3001**. **Do not add a public domain** to this service.

The Nginx proxy forwards `/api/calendar/*` to the private service. Your current domain `dashboard.digitaloxide.online` stays on the `dashboard` service and port **80**.

In Dokploy open this Compose project's **Environment** panel and add the variables below. Dokploy renders these into the Compose .env file for deployment.

```dotenv
PUBLIC_URL=https://dashboard.digitaloxide.online
CALENDAR_ADMIN_PASSWORD=YOUR_LONG_RANDOM_PRIVATE_PASSWORD
CALENDAR_ENCRYPTION_KEY=64_HEX_CHARACTERS
CALENDAR_SESSION_SECRET=64_HEX_CHARACTERS

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
```

Generate the two separate 64-character hex secrets using `openssl rand -hex 32` **twice**. The admin password must be **at least 16 characters**. Set distinct values for the two secrets and keep them in a password manager. Do not commit real secrets to GitHub.

**Do not change `CALENDAR_ENCRYPTION_KEY` after connecting accounts** unless you plan to disconnect and reconnect them. Encrypted data is stored in the persistent Docker volume `calendar_data` and is unreadable after changing the key.

Deploy again in Dokploy. Check `https://dashboard.digitaloxide.online/api/calendar/health`; a healthy configured instance should return `{"ok":true,"configured":true}`. If configured is false, a required environment variable is missing or invalid.

**Safety:** Calendar Connect only protects its API and event data; the remaining dashboard page is still publicly accessible. Other Home widgets might contain local data and should not be used to store secrets. For full privacy, add an access control layer to the entire domain.

## 2. Google Calendar — OAuth application

1. Open [Google Cloud Console](https://console.cloud.google.com/), create or select a Google Cloud project, and enable the **Google Calendar API**.
2. Configure the **Google Auth Platform** OAuth consent screen. For personal use, use External / Testing and add your Google account as a **test user**. Google may require app verification for wider deployment or long-lived external access.
3. Create OAuth credentials of type **Web application**.
4. Add this **exact authorized redirect URI**:
   `https://dashboard.digitaloxide.online/api/calendar/google/callback`
5. Add client ID and client secret to Dokploy as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Redeploy.
6. In Dashboard **Settings → Calendars**, unlock Calendar Connect, then click **Connect Google Calendar**.

Scopes are read-only: `calendar.events.readonly` and `calendar.calendarlist.readonly`. Google may expire refresh tokens for apps left in external Testing mode; reconnect if prompted.

## 3. Outlook / Microsoft 365 — Microsoft Entra

1. Open [Microsoft Entra admin center](https://entra.microsoft.com/), **App registrations → New registration**.
2. Choose an account type that supports the Microsoft accounts you want (e.g. **Any organizational directory and personal Microsoft accounts**).
3. Add a **Web** redirect URI:
   `https://dashboard.digitaloxide.online/api/calendar/microsoft/callback`
4. Under API permissions, add Microsoft Graph **Delegated → Calendars.Read**. Access to work or school calendars may require administrator approval.
5. Under **Certificates & secrets**, create a client secret. Copy the **secret value**, not its ID.
6. In Dokploy set `MICROSOFT_CLIENT_ID` to the app (client) ID, `MICROSOFT_CLIENT_SECRET` to that secret value. Redeploy.
7. In Dashboard **Settings → Calendars**, unlock the calendar service and click **Connect Outlook / Microsoft 365**.

The app requests only `Calendars.Read` and `offline_access`; it does not access email.

## 4. Apple iCloud Calendar — CalDAV

1. Open [Apple Account](https://account.apple.com/).
2. Create an app-specific password for a third-party calendar client, if your account supports this method. Apple's current authorization options vary by application. **Do not use your normal Apple Account password.**
3. In Dashboard **Settings → Calendars**, unlock the service, enter your Apple Account email and the **app-specific password**, then connect.
4. Select the iCloud calendars to display.

iCloud access is via CalDAV, not Google-style OAuth. Discovery and recurring-event handling are best-effort and should be tested with your account. An Apple app-specific password can be revoked through Apple Account settings.

## 5. Troubleshooting

- **502 after deploying:** check Dokploy domain routing points to the `dashboard` service on port 80. Check Nginx and `calendar` service logs.
- **Calendar Connect not configured:** set `PUBLIC_URL`, `CALENDAR_ADMIN_PASSWORD`, `CALENDAR_ENCRYPTION_KEY`, and `CALENDAR_SESSION_SECRET`.
- **Google/Outlook link absent:** set that provider's client ID and client secret, then redeploy.
- **OAuth redirect URI mismatch:** copy the exact HTTPS callback URL above into the provider application.
- **Not receiving events:** select calendars, then click **Refresh now**; check the status message. Connected providers only show upcoming events.
- **iCloud connection fails:** check Apple Account email and an app-specific password. CalDAV services may route through iCloud's per-account server shard.
- **Changes not showing:** redeploy Dokploy and refresh the dashboard in your browser; the service worker prefers live resources.
- **Browser asks for a password:** enter the dedicated private Calendar Connect password set in Dokploy, not a Google/Microsoft/iCloud password.

## Developer notes
The browser calls same-origin `/api/calendar/*`. The service uses HttpOnly Secure SameSite=Lax authentication cookies, origin checks on mutations, HMAC signing, login rate limiting, and AES-256-GCM encrypted persistence. OAuth flows use a short-lived state token. This is a **single-household / single-owner** integration, not a multi-tenant login system. Keep the application behind HTTPS and update dependencies regularly.

### Provider references
- Google OAuth: https://developers.google.com/identity/protocols/oauth2/web-server
- Google Calendar events: https://developers.google.com/workspace/calendar/api/v3/reference/events/list
- Microsoft authorization: https://learn.microsoft.com/en-us/graph/auth-v2-user
- Microsoft calendarView: https://learn.microsoft.com/en-us/graph/api/user-list-calendarview
- Apple third-party calendar access: https://support.apple.com/en-us/121539

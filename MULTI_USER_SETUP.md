# Digitaloxide Home: accounts and upgrade

## Existing installations (Dokploy)

1. Before deploying, back up the entire persistent calendar_data volume, including the encrypted file and calendar-local-key (if present). Retain the existing CALENDAR_ENCRYPTION_KEY environment variable if set. Back up the current deployment configuration too.
2. Deploy the dashboard and calendar containers from the same revision. Do not recreate or clear the calendar volume.
3. Open /admin (or /Admin), and sign in as **asis85** using the same Calendar Connect admin password you used before the upgrade. Existing installations that explicitly set CALENDAR_ADMIN_USERNAME use that username instead. The old password-only login and old browser login cookies no longer work.
4. Under My account, optionally change the sign-in username. General settings controls the separate dashboard greeting name and theme. Save the selected destination; named dashboard profiles and custom TV layouts retain their own settings. A TV/profile's explicitly chosen appearance colors take precedence over the default browser theme in the four-card layout.
5. Under Users & invitations, generate a standard-user invitation and share the one-time code privately. The recipient opens /admin, selects Create account with invite, and chooses their own username and a password of at least 16 characters. Invitations expire after seven days; registration without a valid invite is disabled.

## What migration preserves

The first administrator receives the existing encrypted calendar connections, master dashboard, drafts saved as profiles, display device keys, old shared display key, per-display settings, and EcoFlow configuration. Google and Microsoft OAuth app registration remains system-wide; only system administrators can change it, but each user establishes their own provider account connection. No calendar passwords or OAuth access tokens are exposed to clients.

Existing paired displays keep their device tokens and continue using the same heartbeat, settings, calendar and energy endpoints. The original shared read-only display key remains valid. Pairing a new TV requires approval by the intended account owner. The pairing code is not listed to other signed-in users. A system administrator can invite additional system administrators; their personal data is also isolated.

Unpaired anonymous browser layouts now use a distinct local storage key; authenticated dashboards use server settings and do not write account data into that shared cache. The old unpaired browser-local cache is not migrated into arbitrary user accounts. Dedicated paired displays retain their local offline layout cache. Browser-local-only unsaved settings that were never published are not part of the server migration; export them before upgrading if you need them.

## Fresh installs

Set PUBLIC_URL to the actual HTTPS origin. If CALENDAR_ADMIN_PASSWORD is configured (minimum 16 characters), the first account is created automatically as CALENDAR_ADMIN_USERNAME (default asis85). Otherwise open /admin, use the one-time setup code from the calendar service logs, and choose the first administrator username/password. Setup becomes unavailable immediately afterward. The environment bootstrap password is hashed on first migration; later changes to the environment do not change the existing account password.

## Verification and rollback

Run `npm install --prefix calendar-server` and `npm test --prefix calendar-server`. Integration tests create synthetic encrypted legacy data and verify account migration, isolation, login, invitation reuse rejection, role enforcement, pairing and restart. They mock external calendar requests. Validate your actual Google/Microsoft/iCloud connection and paired Samsung/Apple TV displays after deploying.

This migration changes the encrypted data schema. To revert to the old server, restore the pre-upgrade volume backup rather than pointing the old software at the migrated volume. Any changes made after that backup would be lost. Never expose the calendar volume publicly.

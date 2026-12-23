# Family & Chores (web and Digitaloxide Home OS)

Deploy both the dashboard and calendar service from the same commit. The existing encrypted calendar volume is reused; no SD card reflash, account migration, or native Apple app update is required. No new credentials or database are required.

## Setup
1. Sign in to Admin and open **Family & Chores**.
2. Set the household time zone in the full-screen schedule section (the account's configured IANA zone is used initially, otherwise UTC). Enter daily show times in 24-hour format, enable the schedule if desired, and save. Scheduled boards are opt-in and only appear on paired/legacy-key displays; they do not interrupt a live sports/Plex takeover, reminders, settings or night mode. Busy time windows are skipped, not replayed later.
3. Create household members with 6–10 digit PINs. Copy each personal link and share it privately. Kids sign in at /chores using their PIN. The link contains only a random member ID, not a credential. No child account requires an email address.
4. Create chores with start date, due time, daily/weekly/monthly/once recurrence, selected members, weekly rotation (optional), points and approval (optional). Monthly day 29–31 is skipped in months without that date. Each selected member gets their own occurrence; rotating assignments select one member per week from the start date.
5. Choose Chores as a browser dashboard card in Dashboard Profiles → Layout. The native slot layout is preserved separately. The Chores button beside Settings opens the full board manually; a member must enter their own PIN to mark a task complete on a shared screen.
6. Approve pending chores in Admin, if required. Completed chores, points and history are stored with the household and synchronize on the next poll (roughly 10–15 seconds).

Archive and recreate a schedule to edit it without altering historical completions. Existing native Apple TV/iPad apps continue to use the previous native card layout; dedicated native chore screens are not in this release. Points are tracked, but a reward redemption shop, QR image generation, missed-chore carryover and reminder notifications are future enhancements. The child portal is an online web app, with a home-screen manifest; no private content is stored in offline caches.

Security: PIN hashes are salted, session tokens are hashed and scoped separately from the account, state-changing endpoints use the existing same-origin check, login attempts are rate-limited, and a child may only complete assignments belonging to them. Disabling a member or resetting their PIN revokes their child sessions. Existing signed-in admin and display credentials remain unchanged.

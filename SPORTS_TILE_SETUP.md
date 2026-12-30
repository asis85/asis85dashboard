# Digitaloxide Home v3.3 — Combined Sports Card (NFL + MLB)

The existing NFL card is automatically upgraded to **Sports**. The new card inherits the old NFL card's position, size and visibility from saved layouts, including the server-synchronized master dashboard. Your previously selected NFL team is preserved.

## What's new

- One **Sports** tile for NFL football and MLB baseball; select a favorite team in each league.
- Toggle NFL and MLB independently.
- Alternate the two sports automatically every **10, 20, 30 or 60 seconds**, or select **Manual only**. The default is **20 seconds**.
- Show a team logo, record, standing when provided, upcoming matchup and kickoff/first pitch countdown.
- During a game, show a live score and game period (NFL quarter/clock or MLB inning).
- Keep a recent final score briefly, then switch back to the next scheduled matchup.
- During MLB offseason, show team information with an explicit no scheduled game message. Do not mislabel an old score as live.
- NFL and MLB scores refresh approximately every minute when a game is live and otherwise approximately every five minutes. These public ESPN sources are unofficial and may be delayed or temporarily unavailable.
- Updating either sport refreshes only the Sports tile and preserves the iCloud Photos slideshow.

## Dashboard Settings

Open **Settings → Sports**:
1. Enable/disable NFL and choose the NFL team.
2. Enable/disable MLB and choose the MLB team.
3. Choose **Switch between NFL and MLB every**, or Manual only.
4. The Sports tile can be resized and moved through **Edit Layout**.

The default NFL team remains your previous selection (otherwise Seahawks). The initial MLB team is **Seattle Mariners**, editable at any time.

## Remote Admin Portal

Open **https://dashboard.digitaloxide.online/admin** and sign in. The previous NFL tab has been replaced with **Sports**, where the same league toggles, favorite-team choices and automatic rotation interval can be managed. Click **Save changes to all screens** to update paired wall displays via Shared Dashboard Sync.

## Deployment

Redeploy the complete Dokploy Compose project, including the **dashboard** and **calendar** services, from the current `main` branch. The footer should say **v3.2** after reloading. No extra database, API key or Docker volume is required.

### Troubleshooting

If MLB information is not showing, open **Settings → Sports → Refresh sports status** and verify that the `calendar` server has been redeployed. If the server cannot access the public ESPN feed, the dashboard attempts the browser-based fallback. In the offseason there may be no upcoming games; this is normal and should not be shown as an error.

Use **Admin → Widgets & layout** to verify that the Sports tile is visible, if you previously hid NFL. If both league toggles are disabled, the card offers a prompt to enable one.

## Automatic offseason filtering (v3.3)

**Settings → Sports** and **Admin → Sports** now include **Automatically hide leagues when their season ends**, enabled by default.

For each selected team, the Sports tile stays active if its schedule shows a live game, a final result within about 36 hours, or an upcoming game within the next 21 days. Otherwise that league is skipped in automatic rotation. When both selected leagues are between seasons, the entire Sports tile is temporarily removed from the wall display, making room for other tiles. The Sports tile reappears automatically as games approach without altering its saved position or size.

A league with unavailable or stale schedule data is kept visible rather than incorrectly classified as out of season. Turning the setting off restores the original always-visible league behavior. Edit Layout always lets an administrator view and arrange the Sports tile, even during the offseason.

This is based on the selected team's available schedule, not a fixed date range; it accounts for NFL postseason and MLB spring training as they approach. The 21-day window is a visibility threshold, not a claim about the exact official start or end of the season.

## Multi-team favorites (v4.1)

In Dashboard Profiles → Widgets → Sports favorites, choose one to five NFL teams and one to five MLB teams. The Sports page also exposes favorites for existing destination settings. Pick single game (live priority), rotating games, or a paginated multi-game scoreboard. The same game is shown once when both participating teams are selected. Live games take priority; the scoreboard lists up to three games per page. Game Day takeover follows a live game until it ends or is dismissed. The legacy single-team fields retain the first selected team for existing native apps.

### NFL timeouts (v4.14.3)

Live NFL scores display remaining timeouts under each score in the Sports card, multi-game scoreboard and Game Day takeover. Filled bars are available timeouts; outlines are used. Counts come from the reported ESPN scoreboard or live situation, including the direct-browser fallback. Missing or stale values display `TO —` rather than zero. Halftime and overtime use new reported values, not locally guessed resets. If the overtime limit is unknown, only the reported number is shown. Native Apple apps have not changed.

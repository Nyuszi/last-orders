# Reddit integration

Score comments and Reddit's review rules, sharing, streaks, daily posts, the moderator menu.

## Score comments (Reddit's review rules)

Required by Reddit: post as the user only after an explicit button, make clear it's from their account and what will appear, and reply to the post's single stickied comment.
- Buttons: "Comment my result" and "Comment the replay link". Both open a confirm sheet (`confirmComment` in `src/main.ts`) showing the exact comment, "from your account u/name", and posting only on "Post as u/name".
- Hidden when logged out (the game fetches `/api/me` once at start).
- Server: `scorePin(postId)` always finds or creates the stickied comment (`pin:post:<postId>` in Redis, older posts under `pin:<date>`). Never a top-level comment.
- Outside Reddit, "Share" copies the text instead.
- Answered and fixed in 0.0.23/0.0.24; waiting for the reviewers' reply (as of 7 Dec).

## Comment format

- Reddit comments stay English on purpose: the server only accepts the English share format (`LAST ORDERS · Night N…`).
- Share comments keep line breaks.
- Shares name the player as `— poured by **name**` (bold, not `u/name`, so no mention ping).

## Shared games

- Shared games don't make new posts: the replay id rides in Reddit's share link (`devvitshare` user data, read with `getShareData()`), on the same night's post.
- Server stores the pours under an 8-letter id (`src/server/shots.ts`, `src/moments.ts`).

## Streaks

- Tracked on the server (Redis `streak:<user>`) but **not shown** to players anymore.

## Daily posts and moderator menu

- Daily post at 00:05 UTC plus an hourly watchdog (at :17).
- Moderator menu: replace tonight, pause/resume posts, calendar status. "Calendar status" once counted 0 days before Dec 1 (fixed in `daysLeft`).

## App setup

- App renamed `last-orders` to `last-orders-saloon` (name taken). The first upload auto-created r/last_orders_saloo_dev as private; the user made it public on 22 Nov.
- `permissions.journeys: true` is set. Journeys aren't recorded for unpublished versions.

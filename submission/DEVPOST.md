# Devpost submission: copy-paste fields

Submitted to Reddit's Game of the Day Hackathon (deadline 8 Dec 2026): https://devpost.com/software/last-orders-3skz7y

---

**Project name**
Last Orders

**Elevator pitch** (≤ 200 characters)
You're the bartender. Slide every drink down a saloon bar into the right customer's circle: bank off brass, dodge Pete's arm, never touch the sheriff's hat. A new bar every day.

**Try it out**
- Subreddit: https://www.reddit.com/r/last_orders_saloo_dev/
- App listing: https://developers.reddit.com/apps/last-orders-saloon
- Code: https://github.com/Nyuszi/last-orders

**Video**: https://www.youtube.com/watch?v=C8jRW0HREJ4

**Built with** (tags)
devvit, devvit-web, typescript, vite, matter-js, canvas, redis, reddit

**Is this a port of an existing game?** No.

---

## About the project

### Inspiration

You know the bit in every western where the bartender slides a drink down the counter and it stops right in the cowboy's hand? I always wanted to try that. Turns out it makes a pretty good daily puzzle: one bar, a few orders, and everyone on Reddit pouring the same night.

### What it does

You run the bar at the Last Orders saloon. The regulars order, and you slide each drink so it stops in the circle in front of whoever ordered it. Closer to the middle, bigger tip.

Aiming is two separate moves, so a shaky hand can't ruin one with the other. Drag sideways on the bar to turn the aim, then pull the beer tap down for strength and let go to pour. On a keyboard it's Q/E and Space. The line shows the first bounce, but not where the drink ends up. Judging the slide is the whole game.

Nothing gets cleared away. Missed drinks stay on the bar and get in the way of the next pour, but you can knock an old miss into its own circle for a trick shot, or serve two customers with one slide for a combo. That's my favourite part.

The bar has a few personalities. Brass rails bounce, wooden ones stop the drink dead, and where there's no rail it goes on the floor. Old Pete dozes on his elbow and his arm slaps across the counter every few seconds. Lavinia cheats at cards: knock her deck and her hidden ace comes out. Touch the sheriff's hat once and he warns you. Touch it again and he leaves, taking his tip with him.

Good pours feel good: perfect pours, trick shots and combos get a gold stamp, coins fly to your tips, and the last serve of the night gets a "Last call!" with a coin rain and a group photo of everyone you served. Misses stay quiet. A near miss just says "So close!"

There's a new bar every day at 00:05 UTC, the same for everyone. Mondays are easy, Saturdays are mean. Every map gets tested before it goes live by a fake bartender with shaky hands. If an average player can't clear it, it doesn't ship.

When you finish, the result card shows your score in tips, a "First try!" trophy if you served everyone on your first go, your badges, and tonight's scoreboard: the top three, the players around you, and the share of players you beat. You can share your result in the comments without spoiling the solution, or copy a link to your game. Whoever opens it watches your replay, then plays the same night or tries your best shot from the exact same bar.

The game speaks 19 languages and picks your device's language by itself.

In the feed the post is just a small card with a Play button. Hit it and the bar opens full height in Reddit's expanded view, because the normal post frame was way too small to aim in.

### How I built it

- Devvit Web, TypeScript and Vite for the client and the server.
- matter-js for physics, on a fixed timestep so the same pour always does the same thing. The server replays every shared game and every score to check it. I spent a lot of time on the friction so drinks slow down like a putt instead of gliding forever or stopping suddenly.
- A hand-made canvas pixel renderer. The customers are pixel sprites, upscaled and shaded.
- A map generator plus a solver and a simulated player. Each map gets hundreds of attempts at different skill levels, and only the fair ones make it into the calendar, which is built a year ahead.
- The Devvit scheduler posts each night on its own, with a watchdog in case it misses. Redis keeps the scoreboards, stats and shared games. Mods can swap a night for a handmade one, pause posting, or check how many days are left.
- Devvit Journeys events for starting, serving, finishing and sharing.
- Translations for 19 languages, with a test that checks every language has every line.
- The character portraits were made with an image model from my own prompts, then cleaned up and cut out by hand.

### Challenges I ran into

Getting the slide to feel right took ages. Early drinks sped up when they touched stuff, or crawled to a stop and sat there twitching. I ended up writing my own rail bounce instead of using the engine's.

"Possible" turned out not to be good enough. One early map could technically be beaten, but a normal player would manage it about 12% of the time. Now every order has to work for a slightly clumsy simulated player at least half the time.

Controls took several playtests. One drag for both aim and strength was too twitchy, so they became two: drag to aim, pull the tap to pour.

### Accomplishments that I'm proud of

- Trick shots and combos. A miss is never fully wasted.
- Shared games: a link replays your whole night, then lets a friend try your best shot from the same bar.
- It runs itself. Maps are tested, posted and backed up without me touching anything.

### What I learned

How hard a physics puzzle feels comes down to how much room for error you get, not whether a solution exists. Measuring that with a clumsy fake player made the daily nights fairer and more fun.

### What's next for Last Orders

- Tuning difficulty from real players' tries.
- More bars and more regulars.
- Letting the subreddit design a bar of the week.

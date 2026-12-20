# Hustle up the Hancock

A 16-bit arcade game about climbing 94 floors of switchback stairs at 875 N. Michigan Ave. Run the flights, jump whatever gets in your way, grab water when you can, and try to beat your best time to the top.

The climber in the purple tee is me. I built it as a side project.

> Unofficial fan game. Not affiliated with or endorsed by Respiratory Health Association or Hustle Chicago®, the real stair climb that used to be called Hustle up the Hancock. To climb it for real or donate, visit [resphealth.org](https://resphealth.org).

## How to play

Pick a mode on the title screen:

- **Full climb:** floors 1 to 94.
- **Quick climb:** floors 1 to 20, for a short session on your phone.

The clock starts after the countdown. You get three hearts and three lives. Lose all your hearts and you tap out, then restart at the last checkpoint. There's one every ten floors.

### Controls

| Action | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| Move | Arrow keys or A / D | Left and right buttons | D-pad or left stick |
| Jump | Space, Z or Up (hold to jump higher) | Jump button | A |
| Pause | P or Esc | Pause | Start |
| Sound | M | Sound on / off | |

### In your way

- **Slow climbers.** Jump over them, or squeeze past at half speed. Firefighters in full gear are slower.
- **Climbers taking a break.** They sit right on the steps. Jump them or get bounced back.
- **Water bottles.** From floor 33 (floor 12 on the quick climb), someone up top starts dropping them. Each hit costs a heart.
- **Puddles.** Step in one and you slide back down.
- **Stairwell doors.** From floor 62 up (floor 16 on the quick climb), some swing open on a timer. The little window lights up first.

### Worth grabbing

- **Pledge tokens:** $25 each toward your fundraising total.
- **Water cups:** on floors 5, 15, 25 and up. Each one restores a heart.
- **Volunteer high-fives:** on floors 7, 17, 27 and up. Five seconds of extra speed.
- **Spare sneakers:** rare, and placed just out of easy reach. Worth an extra life.

Each climb keeps its own record in your browser on that device. Until you reach the top, the title screen shows the highest floor you've made it to, saved the moment you reach each new floor. Once you finish, it shows your best time instead.

### Top ten

Each climb also has a shared top-ten board, under TOP TEN on the title screen. It ranks the highest floor first and the fastest time second, so anyone who reaches the top sits above everyone who didn't. When a run is good enough, the end screen offers a spot. So does Quit to Title, for a run you stop partway; Back skips it. Pick three letters (left and right change a letter, Jump moves on) and choose END. The game remembers your initials for next time.

The board stores only the three letters, the climb, the floor, the time and the date. There are no accounts.

Every score is checked by replaying it. While you climb, the game records which of left, right and jump are held on each step, a few kilobytes for a whole climb, and sends that along with your initials. The server plays those controls back through the same game code and saves the floor and time the replay reaches. If they don't match what the game sent, the score is turned away, so a score has to come from a real climb. The server also signs a ticket when each climb starts and won't take more play than the real time since then. Each ticket counts once, and one sender can only submit a few times a minute. A list of rude three-letter words is turned away. A bot that really plays the game could still post a strong score, so I can remove any entry (see Deploying).

## Run it locally

You need Node.js 20.9 or newer (the minimum for Next.js 16) and npm.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build |
| `npm start` | Serves the production build |
| `npm test` | Runs the Vitest suite |
| `npm run lint` | Runs ESLint |

### Play on your phone

1. Put your phone on the same Wi-Fi as your computer.
2. Find your computer's local IP address (for example `192.168.1.20`).
3. Add that address to `allowedDevOrigins` in `next.config.ts`. Replace the ones already there, since they belong to my machine. Next.js 16 blocks its development scripts for any address besides localhost, so without this the page loads and the game never starts.
4. Run `npm run dev` and open `http://<your-address>:3000` on your phone.

### Dev shortcuts

These only work in development builds:

- `]` skips ahead five floors.
- `\` jumps to the floor just below the top.
- `window.__hustle` in the browser console exposes the running engine.

A run that uses a skip is never saved as a best time or offered a spot on the board.

## How it's built

- **Next.js 16, React 19 and TypeScript.** React only handles the page, the canvas and the touch buttons. The game itself is plain TypeScript in `src/game`.
- **A small custom engine** with no game library. It draws to a 256x224 canvas, the Super Nintendo's resolution, runs at a fixed 60 updates a second, and scales up in whole steps so the pixels stay sharp.
- **One fixed course** from a seeded random number generator, stepped at a fixed rate with arithmetic every browser computes the same way. Every run faces the same stairwell, times are comparable, and the server can replay a run exactly. If you change anything that alters how a run plays out, bump `SIM_VERSION` in `src/game/replay.ts`; the replay test fails as a reminder.
- **Art in code.** The stairwell, the skyline in the window strip, the other climbers and the HUD font are all drawn in code in `src/game/art`. My character sprites and the title portrait are image files in `src/assets`.
- **Synthesized sound.** The chiptune loop and sound effects are generated with the Web Audio API. There are no audio files.
- **Top-ten boards** live in Upstash Redis, reached through two route handlers in `src/app/api/scores`. Board reads are cached for a few seconds, by Vercel's CDN and by the server, so a flood of requests mostly never reaches the database. The game works the same when the boards are offline.
- **Tests.** Vitest covers stair physics, the level generator, the climbing rules (checkpoints, climbers you can jump, dev skips not counting), time and dollar formatting, saved best times and floors, the top-ten rules and server checks, and run replays (a test autopilot plays real climbs, hazards and all, and the replays have to land exactly where it did).

```
src/
  app/            page, layout, styles
    api/scores/   top-ten routes: read the boards, start a climb, add a score
  components/     Game.tsx mounts the canvas and touch controls
  assets/         player sprite sheets and title portrait
  game/
    config.ts     every tunable number: gravity, jump, speeds, lives
    engine.ts     game loop and screens
    world.ts      rules: hazards, pickups, hearts, checkpoints
    level.ts      builds the 94-floor course
    physics.ts    slopes and one-way stairs
    render.ts     draws each frame
    input.ts      keyboard, touch and gamepad
    audio.ts      music and sound effects
    storage.ts    saved bests
    leaderboard.ts  top-ten rules shared by the game and the server
    replay.ts     records a run's controls and replays them
    autopilot.ts  a test bot that plays real climbs
    scores.ts     the game's calls to the top-ten routes
    art/          palette, sprites, stairwell, skyline, font
  server/
    scores.ts     top-ten checks, run tickets, replays, and the database
```

### Swapping the player art

The player loads three sprite sheets from `src/assets`. Each sheet is a grid three cells wide and two tall, with one pose per 512x512 cell. Each pose faces right, on a transparent background. The loader crops each pose and shrinks it to game size (about 28 pixels tall for standing). It adds a dark outline and makes a flipped copy for running left. Which cell plays which move is set in `MAP` in `src/game/art/playerArt.ts`.

New sheets drop straight in if they follow the same layout. They work best when every pose is drawn at the same scale with the feet on the same baseline.

## Deploying

On Vercel, import the GitHub repo and it builds on every push. The game page is static. The top-ten routes run on the server.

The top-ten boards need an Upstash Redis database. In the Vercel project, open Storage, add Upstash Redis from the Marketplace (the free plan is plenty), and connect it to the project. That adds the database address and token as environment variables, and the next deploy picks them up. Optionally set `LEADERBOARD_SECRET` to sign run tickets with your own key; otherwise one is derived from the database token.

Until a database is connected, the live game plays normally and the board says it's offline. The dev server keeps its boards in memory when no database is set, so you can try the whole flow locally. They're gone when it restarts.

### Removing a board entry

Each board is a sorted set in the database, `hustle:board:full` and `hustle:board:quick`. An entry is stored as initials, floor, time in hundredths of a second, date and id, for example `ABC|42|18102|2026-12-20|x1y2z3w4`. To remove one, open the database from the Vercel project's Storage tab (or in the Upstash console), find the entry in its data browser, and delete it there, or run the command with the entry exactly as stored:

```
ZREM hustle:board:full "ABC|42|18102|2026-12-20|x1y2z3w4"
```

The game shows the change within about half a minute, once the cached copies expire.

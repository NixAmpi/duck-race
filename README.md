# Duck Race

Pick a random winner with a duck race. Add names, press start, and the first duck across the line wins. Every duck has the same chance.

Pick one of three venues (Lagoon, Sunset Canal or Moonlit Lake), each with its own scenery, light and ambient sound. Tap a duck in the list to open its customizer: a colour, a pattern (spots, stripes, belly patch, stars, two-tone), a hat or one of the themed outfits (pirate, wizard, cowboy, ninja, racer, detective, viking, astronaut). Races hold 2 to 100 ducks. With large fields, name tags are kept for the leaders and the rest show their place number.

During the race, optional announcements call lead changes, the final stretch and photo finishes. The results screen shows the winning time, the winning margin and the number of lead changes, and you can copy the results or download them as a CSV file.

## Settings

Settings are grouped in four tabs on the setup screen:

| Tab | Settings |
| --- | --- |
| Race | Race length, remove the winner after each race |
| Venue | Lagoon, Sunset Canal or Moonlit Lake |
| Sound | Sound effects and music on or off; overall volume, music level, effects level |
| Display | Camera, graphics quality, name tags, motion, race announcements |

Camera modes: **Cinematic** (moves with the race and pushes in for the finish), **Follow leader**, **Wide** (the whole field in view) and **Steady** (no camera moves). Graphics quality is Auto, Low, Medium, High or Ultra. Auto starts at High and steps down if the frame rate stays below 42 fps. Motion follows the system's reduced-motion setting unless you choose Reduced or Full.

None of these settings change who wins.

It runs entirely in the browser. Names, settings and past winners are saved in localStorage on your device.

## Run it

You need Node 20.19+ or 22.12+. The commands work in PowerShell.

```powershell
npm install
npm run dev        # development server, http://localhost:5173
npm run build      # type-check, then build to dist/
npm run preview    # serve the built app
npm run fairness   # simulate 4,000 races and check the odds
```

## Deploy

`dist/` uses relative URLs, so it works from any static host or sub-folder. On Cloudflare Pages, set the build command to `npm run build` and the output directory to `dist`.

The fonts (Fredoka, Plus Jakarta Sans, Space Grotesk) come from Google Fonts. Offline, the app falls back to system fonts. All artwork is drawn in code and all sound is synthesised: there are no image or audio files.

## Keyboard shortcuts

| Key | During a race |
| --- | --- |
| Space | Pause or resume |
| L | Open or close the live standings |
| C | Cinematic mode: hides the panels, closer camera |
| F | Enter or leave fullscreen |

If you reach a button with Tab, Space presses that button instead. In the duck customizer, Escape closes it. In the venue picker, the settings tabs and the customizer tabs, the arrow keys move between options.

## Is it fair?

Yes. Every duck draws its speed, wobble and surges from the same random distributions, and lanes only affect where a duck is drawn. The engine runs in fixed steps from a random seed, so frame rate, screen size and pausing cannot change who wins.

Output of `npm run fairness`:

```
Duck Race fairness: 4000 races, 8 ducks, 15 s

Expected share per duck: 12.50% (tolerance ±1.5)
  Duck 1     491 wins   12.28%
  Duck 2     521 wins   13.03%
  Duck 3     499 wins   12.47%
  Duck 4     480 wins   12.00%
  Duck 5     507 wins   12.68%
  Duck 6     479 wins   11.97%
  Duck 7     491 wins   12.28%
  Duck 8     532 wins   13.30%
Wins by lane: 12.63%  11.58%  12.55%  12.63%  13.38%  12.65%  12.55%  12.05%

Winning time: average 14.98 s (chosen 15 s), range 12.43–17.25 s
Lead changes: average 6.8 per race

Same seed, same result (200 seeds, 8 ducks):
  uneven frame times (4–100 ms)  200/200 identical → PASS
  144 Hz frames                  200/200 identical → PASS
  20 fps frames                  200/200 identical → PASS
  pausing and resuming           200/200 identical → PASS
  different looks                200/200 identical → PASS
  all the same name              200/200 identical → PASS

Four entries all named "Ana", 2000 races: 24.9%  25.1%  23.6%  26.3% → PASS (±3 points)

Largest deviation: 0.80 points → PASS
Winning time within 5% of target → PASS
```

The output also lists average winning times for 2, 8, 30 and 100 ducks at each race length.

To try other sizes, pass races, ducks and seconds: `npm run fairness -- 10000 20 30`. The ±1.5 point limit suits about 4,000 races or more.

Times are race-clock times. The clock slows down with the slow motion near the finish, so the race takes a second or two longer to watch.

If the winner finished more than 7 seconds before the last ducks, those ducks are ranked by distance and have no finish time.

## Folder structure

```
scripts/fairness.mjs       race simulation and fairness check
src/
  App.tsx                  screen flow, saved state and its validation
  types.ts                 shared types
  lib/race.ts              race engine: seeded, fixed-step, pausable
  lib/ducks.ts             palettes, patterns, accessories, unique looks, name parsing
  lib/motion.ts            shared animation timings and easings
  lib/audio.ts             synthesised sound effects, music and venue ambience
  lib/fullscreen.ts        fullscreen with a Safari fallback
  render/drawDuck.ts       the duck artwork
  render/duckSprite.ts     pre-rendered wing cycle, for speed
  render/environments.ts   the three venues: palettes, scenery, lighting, thumbnails
  render/scene.ts          scenery, water, camera modes, quality levels, ducks, name tags
  hooks/useLocalStorage.ts saved state
  components/              screens, panels and UI parts, including
    ScenePreview.tsx       live venue preview on the setup screen
    DuckCustomizer.tsx     dialog for a duck's name, colour, pattern and hat
    SettingsPanel.tsx      the four settings tabs
    ui/Segmented.tsx       segmented control used in the settings
```

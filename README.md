# Emberwing — Volcano Archipelago Rescue

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Zikri167/makefun-emberwing-20261219-v2/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Zikri167/makefun-emberwing-20261219-v2/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

An original flight game for the [make.fun](https://make.fun) best-flight-game bounty.
Fly the Emberwing, a low-wing rescue plane, over one volcanic island at golden hour,
dusk and night: thread ember rings from the harbour city to the crater rim, water-bomb
the Pinefall forest fire with a slung bucket, thread the red canyon gates, drop a
rescue crate to a boat under the city lights, and grease a dusk landing on runway 09.

## Play

Serve the `game/` folder with any static file server and open `index.html` in a
desktop browser. The game is plain static files — no build step, no libraries,
no network requests — and every sound is synthesised with WebAudio.

- **W/S or ↑/↓** climb / descend · **A/D or ←/→** bank · **mouse drag** steer, **wheel** throttle
- **Shift/Ctrl** throttle · **Space** drop water / crate · **C** chase / cockpit / orbit camera
- **G** gear · **F** flaps · **B** brake · **1–5** choose sortie · **P** pause · **H** help · **M** mute · **R** restart

Bank to turn, pitch trades speed for height, slow flight stalls, and fuel and hull
turn every sortie into decisions. The HUD always shows altitude, speed and heading
tapes, a mission card, score and combo, and a living minimap of the island.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Source is split by job under `game/src/`: `world` (island geography), `render`
(painter 3D scene), `aircraft`, `cockpit`, `hud`, `missions`, `physics`, `input`,
`audio` and `effects`. MIT licensed; see `LICENSE`.

# Jim's Temples

Status: ready-for-agent


## Context

New project: `/Users/js/demo-2d` holds only agent docs. The goal is a browser game in the spirit of *A Link to the Past*. Jim, armed with a sword, clears procedurally generated temples of monsters, puzzles and loot, each ending in a boss. Assets must be license-free with no attribution. It must play on keyboard and controller.

## Decisions made with the user

| Topic | Decision |
|---|---|
| Tech | Web, React + PixiJS |
| Hero | "Jim" everywhere; no "Jimmy Neutron" name or likeness, so publishing stays possible |
| Art and audio | Ninja Adventure pack (pixel-boy), listed as CC0 1.0, no attribution required |
| Run | Roguelike: 5 random temples, the fifth with a final boss, then optional endless mode |
| Temple | 8-12 rooms, growing by about 2 per temple; one screen per room with a sliding transition |
| Puzzles | Block and plate, crystal switch, light beam |
| Combat | Four-direction sword with knockback, dodge roll with invulnerability |
| Drops | Hearts, coins, small keys, temporary power-ups; collected by walking over them |
| Powers | Raw strength only, lost on death: treasure room, 1-of-3 after each boss, shop between temples |
| Coins | One wallet, spent in shops or on permanent upgrades before a run |
| Death | Back to a new temple 1. Jim keeps his permanent upgrades and half his coins; he loses all powers and temple progress |
| Bosses | 3 bosses with harder variants for repeats, plus a unique final boss |
| Saving | Coins, upgrades and records persist across runs; the run is saved in the shop between temples |

**Controls** (both inputs live, hints follow the last one used)

| Action | Keyboard | Controller |
|---|---|---|
| Move | WASD / arrows | Left stick / D-pad |
| Sword | J / Space | X |
| Roll | K / Shift | A |
| Interact | E | B |
| Pause | Esc | Start |

## Defaults I chose (not discussed; change any of them)

- **Screen:** 320x192 internal, scaled by whole numbers: a 20x11-tile room (16px tiles) plus a 16px HUD strip. HUD shows hearts, coins, keys, active power-up and a small minimap.
- **Powers:** sword damage, max heart, move speed, sword reach, roll cooldown, critical chance, coin bonus, heal on room clear.
- **Permanent upgrades:** smaller, capped versions of max heart, damage and speed, plus "start with one power". Prices rise per level.
- **Temporary power-ups (10s):** speed, double damage, shield.
- **Monsters:** chaser, ranged shooter, charger; health and damage scale with temple number.
- **Death details:** the coin loss is rounded in Jim's favour and saved immediately, along with deleting the saved run. The upgrade screen opens before the next run.
- **Closing the tab mid-temple** resumes at the last save point with the coins held then, so quitting can't be used to bank coins.
- **Winning** keeps all coins and upgrades; powers reset for the next run.
- **Pause:** losing focus or the controller pauses the game.
- **Desktop browsers only**, English text, no touch controls.

## Architecture

Vite + TypeScript, React, `pixi.js` 8, `@pixi/sound`, Vitest, Playwright. Game rules run in a fixed 60 Hz step and never import Pixi, so generation, puzzles and combat are testable without a browser. All randomness in the rules comes from one seeded generator; `?seed=` in the URL reproduces a temple.

- `src/sim/`: `world.ts` (step), `player.ts`, `monsters/`, `bosses/`, `combat.ts`, `loot.ts`, `puzzles/{blocks,crystal,beam}.ts`
- `src/gen/`: `graph.ts` (room graph and locks), `templates/` (room layouts as text grids), `populate.ts`, `validate.ts`
- `src/run/`: `run.ts` (temple sequence, scaling), `powers.ts`, `economy.ts`, `save.ts` (versioned localStorage)
- `src/input/`: keyboard and gamepad mapped to one action state; stick dead zone, rumble where supported
- `src/render/` and `src/audio/`: Pixi scenes, room transition, sound; read the simulation, never change it
- `src/ui/`: React components for title, HUD, minimap, pause, power choice, shop, upgrades and death screens, all usable by controller

**React and Pixi:** React owns the page and mounts one Pixi canvas. Pixi draws the game directly, without `@pixi/react`, so React never re-renders per frame. The UI reads a small store (`useSyncExternalStore`) that updates only when a displayed value changes, and sends commands such as "buy" or "resume" back to the game.

**Generating a temple**
1. Place a main path from entrance to boss on a grid, then add side branches.
2. Lock the boss wing. Put the key in a monster room reachable without it. Add 2-3 puzzle rooms and one treasure room.
3. Fill each room from a template matching its doors, then vary monsters, mirror rotations and starting switch state.
4. `validate.ts` explores the result and checks that the boss, treasure and every key are reachable, whatever order keys are used in. On failure, retry with the next derived seed.

**Avoiding stuck puzzles:** every block room has a reset plate. Crystal barriers never rise under Jim. Beam rooms never start solved. Every puzzle template has an automated solvability test.

## Milestone 1: one playable temple

1. Scaffold the project; write `GLOSSARY.md` (run, temple, room, power, power-up, upgrade), the spec at `.scratch/jim-temples/spec.md`, and an ADR for separating rules from rendering.
2. **You download** "Ninja Adventure - Asset Pack.zip" from https://pixel-boy.itch.io/ninja-adventure-asset-pack into `assets-src/`. I check its contents and any license file, copy only what we use to `public/assets/`, and record sources in `ASSETS.md`. Until then I use placeholder shapes.
3. Movement, collision, sword, roll and input for both devices in one test room.
4. Monsters, drops, pickup and HUD.
5. The three puzzles, with templates and solvability tests.
6. Temple generator, validation, room transitions, minimap.
7. Treasure room and power, first boss, victory and death screens, music and sound effects.

**Stop here for you to play it and comment on feel and difficulty.**

## Milestone 2: the full run

1. Five-temple sequence with scaling, 1-of-3 boss reward, shop between temples.
2. Title screen, permanent upgrades, records, save and resume.
3. Two more bosses, harder variants, the final boss, endless mode.
4. More room templates and a balance pass.

## Risks

- **Missing sprites:** the author's older GitHub copy has swords, hearts, walls and floors, but I found no crystal, mirror or pressure plate. Anything the full pack also lacks, I draw as 16x16 sprites in the same palette.
- **Repetition:** 8-12 rooms per temple uses templates up quickly. Target about 20 for milestone 1 and 40 for milestone 2, with mirrored variants.

## Verification

- **Unit tests (Vitest):** damage, roll invulnerability, loot pickup, wallet, death (half the coins, upgrades kept, powers and saved run gone), save round trip, each puzzle's rules.
- **Generator test:** 1,000 seeds at each of the 5 temple sizes. Every temple passes validation, has exactly one boss room, and the same seed gives the same temple.
- **Browser tests (Playwright):** start a temple, move, kill a monster and collect its drop, once by keyboard and once with a simulated gamepad. No console errors.
- **By hand:** `npm run dev`, finish a temple with the keyboard, then with a real controller (you, since I can't hold one). Check unplugging the controller mid-fight pauses the game.
- `npm run build` succeeds and the built version plays through `npm run preview`.

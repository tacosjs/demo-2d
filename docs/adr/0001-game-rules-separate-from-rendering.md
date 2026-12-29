# 1. Game rules are separate from rendering

Status: accepted (2026-12-29)

## Decision

Everything in `src/sim`, `src/gen` and `src/run` is plain TypeScript. It never imports PixiJS, React or browser APIs (`save.ts` receives its storage as an argument). The world advances in fixed 60 Hz steps from an input state, and all randomness comes from one seeded generator. Each step returns events, which rendering, sound and rumble react to.

React draws menus and the HUD from a small store. PixiJS is driven directly, without `@pixi/react`, so React never re-renders per frame.

## Consequences

- Combat, puzzles and thousands of generated temples are tested in Node without a browser.
- A seed reproduces a temple exactly.
- Visual effects cannot influence the rules, and must be derived from state or events.

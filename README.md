# Jim's Temples

A Zelda-like roguelike in the browser: React for the screens, PixiJS for the game.

    npm install
    npm run dev        # play at http://localhost:5173
    npm test           # rules, 5,000 generated temples, bot playthroughs
    npm run test:e2e   # browser tests, needs: npx playwright install chromium
    npm run build

Add `?seed=123` to the address to replay a run; the pause screen shows the current seed.

- Design and decisions: `.scratch/jim-temples/spec.md`
- Balance: `src/run/scaling.ts` (monsters), `src/run/upgrades.ts` and `src/run/run.ts` (prices), `src/sim/bosses/` (bosses)
- Vocabulary: `GLOSSARY.md`
- Room layouts, drawn as text: `src/gen/templates/index.ts`

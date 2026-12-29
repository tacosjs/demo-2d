# Assets

Almost everything comes from the [Ninja Adventure - Asset Pack](https://pixel-boy.itch.io/ninja-adventure-asset-pack) by pixel-boy and AAA. Its README and license file release it under CC0 1.0: free for any use, including commercial, with no attribution required. The license text ships with the game in `public/assets/LICENSE.txt`.

The title music, `public/assets/music/title.ogg`, is "Retro Mystic" from [Kenney](https://kenney.nl)'s Music Loops 1.1 pack, also CC0 1.0.

Only the files the game uses are copied to `public/assets/`. The full pack stays in `assets-src/`, which Git ignores.

The pack has no mirrors, light source, lowered barriers, reset plate, portal or sword sweep. Those are drawn in `src/render/art.ts`, original to this project. Plates turn green, and the Big Heart power golden, by recolouring the pack's red ones.

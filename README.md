# Odd Angles

A dusk-coloured perspective puzzle, made for [Tinkerbin](https://tinkerbin.co.uk).

The lamplighter lives in little paper worlds that float in the evening sky. The rule is simple and a bit mad: **if two walkways look joined, they are joined.** Turn the world in quarter turns until a far-off ledge seems to line up with the one you're standing on, then tap it and walk straight across.

- 12 places, from the Paper Pier at sunset to Starlight Hill at night. Later places add switches that fold extra walkways in and out.
- Drag sideways to turn, or use the ⟲ ⟳ buttons. Tap any tile to walk there, and glowing dots show where you can reach.
- A sparkle and a chime mark the moment a path lines up.
- Three stars for using no more turns than the best. A solver checked every level, so that number really is the fewest possible.
- Each lamp you light sends you a postcard, collected in the Postcards album.

Play it at **https://plan2pixel.github.io/odd-angles/**

Works in a sandboxed iframe, on phones and in the 16:9 Tinkerbin player. Progress in `localStorage`, sound after the first tap with a mute button, and pause with ❚❚, P or Esc. Q/E or the arrow keys turn the world.

```bash
npm install
npm run dev
npm run build
npm run levels   # regenerate src/levels.json with the solver
```

Vite and TypeScript with no runtime libraries. MIT licence.

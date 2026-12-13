# Unicorn

A small pixel-art game: walk your unicorn across a field to the castle, jumping over (or
onto) snails along the way. Inside the castle, jump for the dresses hanging on the walls
(the unicorn wears the last one it grabbed) and find the secret passage at the end. The
passage is a dark cave full of diamonds; its way out leads back to the field, and the game
starts over. Each level has its own looping chiptune, synthesized in the browser; the
sound effects (jumping, squishing a snail, picking things up, a new level) use the same
synth, and the speaker button turns all sound off. Click the unicorn in the top-left corner to open the editor
and redesign it; the game uses your drawing as the sprite.

Everything is drawn with DOM elements, no `<canvas>`.

## Development

This is an npm workspace, so dependencies are installed once for the whole repo and locked in
the root `package-lock.json`. From this directory:

```sh
npm install
npm run dev     # start the dev server
npm run build   # type-check and build to dist/
npm run lint    # oxlint
```

## Layout

- `src/audio` – the music and sound effects: a text format for songs, the three level
  songs, the effects, and a small Web Audio synth that plays them.
- `src/drawing` – the drawing model: layers, pixels, painting, storage. No React.
- `src/presets` – the built-in unicorn and its hair styles.
- `src/game` – shared game pieces: the `Field` model, sky bands, indoor walls, seeded noise,
  the castle, snail, dress and diamond shapes, pickups, and the sprite's animation frames.
- `src/game/levels` – one module per level (`meadow`, `castleHall`, `cave`), each exporting a `Level`;
  `LEVELS` in `index.ts` sets the order they're played in.
- `src/components` – the React UI: `Editor` and its toolbar, and `game/` for the game
  view (`Game` steps through the levels, `LevelRun` plays one, `usePlayLoop` runs the physics).

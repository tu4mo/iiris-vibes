# Pelottava

A spooky little 3D game (_pelottava_ is Finnish for "scary"): roam an endless moonlit
graveyard as a skeleton unicorn with a glossy magenta mane. Dodge or jump over the rocks
and headstones, walk up to a jack-o'-lantern to eat it, and roar to scatter the bats that
follow you around. There's no goal and no way to lose.

The shapes and textures are all generated in code, with no model or image files. It's built
with [three.js](https://threejs.org) through
[React Three Fiber](https://github.com/pmndrs/react-three-fiber).

## Controls

| Key                  | Action                           |
| -------------------- | -------------------------------- |
| `W` `S` or `↑` `↓`   | Walk forwards and backwards      |
| `A` `D` or `←` `→`   | Turn                             |
| `Shift`              | Gallop (hold while moving)       |
| `Space`              | Jump                             |
| `E`                  | Roar (hold)                      |
| Mouse drag           | Look around                      |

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

Everything below is in `src/game`; `src/App.tsx` sets up the canvas, post-processing and
on-screen help.

- `Player` – movement, jumping, eating and the chase camera.
- `SkeletonUnicorn`, `Hair`, `bones` – the unicorn's model and animation, its springy mane
  and tail, and its bone and hair shapes.
- `geometry`, `textures` – shared helpers for building shapes and painting textures in code.
- `World`, `Chunk` – the sky and moonlight, and the 32×32 chunks of scenery that load around
  the player as it moves.
- `layout` – decides what stands where, and how big each kind of prop is. It's seeded, so a chunk always comes back the same.
- `collision` – keeps the unicorn out of solid props and finds nearby pumpkins.
- `Ground`, `GroundCover`, `terrain` – the ground shader, the grass, pebbles and leaves on
  top, and the noise they share so grass grows where the ground is painted green.
- `Pumpkin`, `Wisps` – the pumpkins and the drifting lights.
- `Bat`, `Bats` – the bat model, and the flock that follows the player.
- `controls` – the key bindings.
- `state` – per-frame player state shared outside React, and which pumpkins have been eaten.

import { Vector3 } from 'three'

// Mutable per-frame player state, shared between the player and the world so
// the world can stream chunks and follow lights without React re-renders.
export const player = {
  position: new Vector3(),
  heading: 0,
  /** 0..1, how hard the unicorn is roaring. */
  roar: 0,
  /** World position of the mouth, so the unicorn can line it up with what it eats. */
  mouth: new Vector3(),
}

/** How far each pumpkin has been eaten (0..1), by its seed. Eaten pumpkins stay gone. */
export const eatenPumpkins = new Map<number, number>()

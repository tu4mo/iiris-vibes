import { MathUtils } from 'three'

// Deterministic world layout: the same chunk always generates the same props, so both the
// renderer and the collision checks can regenerate it on demand.

export const CHUNK_SIZE = 32

/** The chunk containing (x, z). Chunks are centred on multiples of `CHUNK_SIZE`. */
export const chunkAt = (x: number, z: number) => ({ cx: Math.round(x / CHUNK_SIZE), cz: Math.round(z / CHUNK_SIZE) })

/** The mound of earth in front of a headstone, in the grave's local space. */
export const GRAVE_MOUND = { offset: 0.9, width: 0.8, length: 1.5 }

export type PropKind = 'tree' | 'grave' | 'cross' | 'rock' | 'pumpkin'

/**
 * Footprint radius and height of each prop at scale 1. Anything at or above a prop's height passes
 * over it, so pumpkins, with no height, are trampled rather than bumped into.
 */
export const SHAPES: Record<PropKind, { radius: number; height: number }> = {
  tree: { radius: 0.32, height: Infinity },
  rock: { radius: 0.55, height: 0.5 },
  grave: { radius: 0.38, height: 1.1 },
  cross: { radius: 0.2, height: 1.4 },
  pumpkin: { radius: 0.53, height: 0 },
}

export type Prop = {
  kind: PropKind
  x: number
  z: number
  rotation: number
  scale: number
  seed: number
}

export function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashChunk(cx: number, cz: number) {
  let h = Math.imul(cx, 374761393) ^ Math.imul(cz, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

export function generateChunk(cx: number, cz: number): Prop[] {
  const rand = mulberry32(hashChunk(cx, cz))
  const props: Prop[] = []
  const add = (kind: PropKind, x: number, z: number, scale: number, rotation = rand() * Math.PI * 2) => {
    // Keep the spawn point clear.
    if (Math.hypot(x, z) < 6) return
    props.push({ kind, x, z, rotation, scale, seed: Math.floor(rand() * 2 ** 31) })
  }
  const scatter = (kind: PropKind, count: number, minScale: number, maxScale: number) => {
    for (let i = 0; i < count; i++) {
      add(
        kind,
        (cx + rand() - 0.5) * CHUNK_SIZE,
        (cz + rand() - 0.5) * CHUNK_SIZE,
        MathUtils.lerp(minScale, maxScale, rand()),
      )
    }
  }

  scatter('tree', 3 + Math.floor(rand() * 5), 0.8, 1.5)
  scatter('rock', 2 + Math.floor(rand() * 5), 0.4, 1.4)
  scatter('grave', Math.floor(rand() * 3), 0.9, 1.2)
  scatter('pumpkin', Math.floor(rand() * 3), 0.7, 1.3)

  // Some chunks hold a small, crooked graveyard.
  if (rand() < 0.35) {
    const originX = (cx + rand() * 0.4 - 0.3) * CHUNK_SIZE
    const originZ = (cz + rand() * 0.4 - 0.3) * CHUNK_SIZE
    const rows = 2 + Math.floor(rand() * 3)
    const cols = 3 + Math.floor(rand() * 4)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rand() < 0.15) continue
        add(
          rand() < 0.25 ? 'cross' : 'grave',
          originX + c * 2.4 + (rand() - 0.5) * 0.5,
          originZ + r * 3.2 + (rand() - 0.5) * 0.5,
          MathUtils.lerp(0.85, 1.2, rand()),
          Math.PI + (rand() - 0.5) * 0.3,
        )
      }
    }
  }

  return props
}

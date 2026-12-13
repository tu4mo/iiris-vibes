import { SHAPES, chunkAt, generateChunk, type Prop, type PropKind } from './layout'

const cache = new Map<string, Prop[]>()

function chunkProps(cx: number, cz: number) {
  const key = `${cx},${cz}`
  let props = cache.get(key)
  if (!props) {
    props = generateChunk(cx, cz)
    // Only the chunks around the player matter; drop the rest now and then.
    if (cache.size > 64) cache.clear()
    cache.set(key, props)
  }
  return props
}

function* propsNear(x: number, z: number) {
  const { cx, cz } = chunkAt(x, z)
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      yield* chunkProps(cx + dx, cz + dz)
    }
  }
}

/**
 * Pushes a circle at (x, z) out of every solid prop it overlaps, so it slides along them.
 * Props lower than `y` are jumped over. Returns the corrected position.
 */
export function resolveCollisions(x: number, z: number, radius: number, y = 0) {
  for (const p of propsNear(x, z)) {
    const shape = SHAPES[p.kind]
    if (y >= shape.height * p.scale) continue
    const ox = x - p.x
    const oz = z - p.z
    const min = radius + shape.radius * p.scale
    const distanceSq = ox * ox + oz * oz
    if (distanceSq >= min * min) continue
    const distance = Math.sqrt(distanceSq) || 1e-4
    x = p.x + (ox / distance) * min
    z = p.z + (oz / distance) * min
  }
  return { x, z }
}

/** The nearest prop of `kind` within `reach` of (x, z) that passes `filter`, if any. */
export function findNearest(x: number, z: number, kind: PropKind, reach: number, filter: (p: Prop) => boolean) {
  let best: Prop | undefined
  let bestDistance = reach
  for (const p of propsNear(x, z)) {
    if (p.kind !== kind || !filter(p)) continue
    const distance = Math.hypot(p.x - x, p.z - z)
    if (distance < bestDistance) {
      best = p
      bestDistance = distance
    }
  }
  return best
}

/** Whether a solid prop at least `height` tall stands within `margin` of the segment from a to b. */
export function isBlocked(ax: number, az: number, bx: number, bz: number, margin: number, height = 1) {
  const sx = bx - ax
  const sz = bz - az
  const lengthSq = sx * sx + sz * sz || 1e-6
  for (const p of propsNear((ax + bx) / 2, (az + bz) / 2)) {
    const shape = SHAPES[p.kind]
    if (shape.height * p.scale < height) continue
    const t = Math.min(Math.max(((p.x - ax) * sx + (p.z - az) * sz) / lengthSq, 0), 1)
    const distance = Math.hypot(ax + sx * t - p.x, az + sz * t - p.z)
    if (distance < margin + shape.radius * p.scale) return true
  }
  return false
}

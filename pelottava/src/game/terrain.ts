import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping } from 'three'
import { mulberry32 } from './layout'

// A tileable noise texture shared by the ground shader and the ground-cover scattering, so grass
// grows exactly where the ground is painted grassy. Two independent fractal noise fields live in
// the red and green channels.

const SIZE = 256

function fractalNoise(seed: number) {
  const rand = mulberry32(seed)
  const out = new Float32Array(SIZE * SIZE)
  let amplitude = 1
  for (const cells of [4, 8, 16, 32, 64]) {
    const lattice = Float32Array.from({ length: cells * cells }, rand)
    const step = SIZE / cells
    for (let y = 0; y < SIZE; y++) {
      const gy = y / step
      const y0 = Math.floor(gy)
      const ty = MathUtils.smootherstep(gy - y0, 0, 1)
      const r0 = y0 * cells
      const r1 = ((y0 + 1) % cells) * cells
      for (let x = 0; x < SIZE; x++) {
        const gx = x / step
        const x0 = Math.floor(gx)
        const x1 = (x0 + 1) % cells
        const tx = MathUtils.smootherstep(gx - x0, 0, 1)
        const top = MathUtils.lerp(lattice[r0 + x0], lattice[r0 + x1], tx)
        const bottom = MathUtils.lerp(lattice[r1 + x0], lattice[r1 + x1], tx)
        out[y * SIZE + x] += MathUtils.lerp(top, bottom, ty) * amplitude
      }
    }
    amplitude *= 0.5
  }
  // Stretch to the full 0..1 range for contrast.
  let min = Infinity
  let max = -Infinity
  for (const v of out) {
    min = Math.min(min, v)
    max = Math.max(max, v)
  }
  return out.map((v) => (v - min) / (max - min))
}

const data = new Uint8Array(SIZE * SIZE * 4)
{
  const red = fractalNoise(1337)
  const green = fractalNoise(4242)
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = Math.round(red[i] * 255)
    data[i * 4 + 1] = Math.round(green[i] * 255)
    data[i * 4 + 3] = 255
  }
}

export const groundNoise = new DataTexture(data, SIZE, SIZE)
groundNoise.wrapS = groundNoise.wrapT = RepeatWrapping
groundNoise.magFilter = LinearFilter
groundNoise.minFilter = LinearMipmapLinearFilter
groundNoise.generateMipmaps = true
groundNoise.needsUpdate = true

function texel(channel: 0 | 1, px: number, py: number) {
  return data[(((py & (SIZE - 1)) * SIZE + (px & (SIZE - 1))) * 4 + channel)] / 255
}

/** Samples a channel the way the GPU's bilinear filter does, with one texture tile per `scale` units. */
function sample(channel: 0 | 1, x: number, z: number, scale: number) {
  const u = (x / scale) * SIZE - 0.5
  const v = (z / scale) * SIZE - 0.5
  const x0 = Math.floor(u)
  const y0 = Math.floor(v)
  const tx = u - x0
  const ty = v - y0
  return MathUtils.lerp(
    MathUtils.lerp(texel(channel, x0, y0), texel(channel, x0 + 1, y0), tx),
    MathUtils.lerp(texel(channel, x0, y0 + 1), texel(channel, x0 + 1, y0 + 1), tx),
    ty,
  )
}

// Grassland is where the broad patch noise, roughened by finer detail noise, crosses a threshold.
export const PATCH_SCALE = 70
export const DETAIL_SCALE = 11
const DETAIL_WEIGHT = 0.35
const GRASS_FROM = 0.45
const GRASS_TO = 0.6

/** 0 on bare earth, 1 on grassland. */
export function grassiness(x: number, z: number) {
  const patch = sample(0, x, z, PATCH_SCALE) + (sample(1, x, z, DETAIL_SCALE) - 0.5) * DETAIL_WEIGHT
  return MathUtils.smoothstep(patch, GRASS_FROM, GRASS_TO)
}

/** The same mask for the ground shader, given the patch (red) and detail (green) noise samples. */
export const GRASS_MASK_GLSL = `float grassMask(float patchN, float detailN) {
  return smoothstep(${GRASS_FROM}, ${GRASS_TO}, patchN + (detailN - 0.5) * ${DETAIL_WEIGHT});
}`

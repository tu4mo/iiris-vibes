import {
  CatmullRomCurve3,
  Float32BufferAttribute,
  LatheGeometry,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { indexedGeometry, merge, taperedTube, type Vec3 } from './geometry'
import { canvasTexture } from './textures'

// The bone material, and the bone and hair shapes the unicorn is assembled from.

function boneTextures() {
  const size = 512
  const layerLines = (ctx: CanvasRenderingContext2D, fill: string) => {
    ctx.fillStyle = fill
    for (let y = 0; y < size; y += 4) ctx.fillRect(0, y, size, 1)
  }

  const map = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = '#f2e4c4'
    ctx.fillRect(0, 0, size, size)
    // Faint tonal variation, like ivory-coloured filament.
    const tints = ['rgba(225,205,165,0.12)', 'rgba(255,250,235,0.14)']
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * size
      const y = Math.random() * size
      const r = 20 + Math.random() * 60
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
      gradient.addColorStop(0, tints[i % tints.length])
      gradient.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // 3D-print layer lines.
    layerLines(ctx, 'rgba(200,180,140,0.08)')
  })
  const bumpMap = canvasTexture(
    size,
    size,
    (ctx) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, size, size)
      layerLines(ctx, 'rgba(0,0,0,0.25)')
    },
    NoColorSpace,
  )
  for (const texture of [map, bumpMap]) {
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(2, 2)
    texture.anisotropy = 4
  }
  return { map, bumpMap }
}

export const boneMat = new MeshStandardMaterial({
  ...boneTextures(),
  bumpScale: 0.6,
  roughness: 0.5,
  // A touch of warmth so the ivory still reads as cream under cold moonlight.
  emissive: '#2a1d0c',
})

/** A long bone hanging down from the origin along -Y: knobbly at both ends, slimmer in the shaft. */
export function longBone(length: number, radius: number) {
  const profile: [number, number][] = [
    [0, -1],
    [1.4, -0.985],
    [1.75, -0.95],
    [1.25, -0.86],
    [1.0, -0.7],
    [0.92, -0.5],
    [1.0, -0.3],
    [1.3, -0.14],
    [1.8, -0.05],
    [1.5, -0.012],
    [0, 0],
  ]
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(Math.max(r * radius, 0.0001), y * length)),
    12,
  )
}

/** A flat bone (shoulder blade, pelvic wing) with rounded edges, outlined by `corners`. */
export function bonePlate(corners: Vec3[], thickness: number) {
  const outline = new CatmullRomCurve3(corners.map((p) => new Vector3(...p)), true)
  const ring = outline.getSpacedPoints(32).slice(0, 32)
  const centroid = ring.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(ring.length)
  const normal = new Vector3()
    .subVectors(ring[8], centroid)
    .cross(new Vector3().subVectors(ring[0], centroid))
    .normalize()
    .multiplyScalar(thickness / 2)

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (const side of [1, -1]) {
    const base = positions.length / 3
    for (const p of [centroid, ...ring]) {
      const q = p.clone().addScaledVector(normal, side)
      positions.push(q.x, q.y, q.z)
      uvs.push(q.x * 3 + q.z * 3, q.y * 3)
    }
    for (let i = 0; i < ring.length; i++) {
      const a = base + 1 + i
      const b = base + 1 + ((i + 1) % ring.length)
      if (side > 0) indices.push(base, b, a)
      else indices.push(base, a, b)
    }
  }
  const rim = new TubeGeometry(outline, 48, thickness / 2, 6, true)
  return merge([indexedGeometry(positions, uvs, indices), rim])
}

const LOCK_TUBULAR = 36
const LOCK_RADIAL = 10

/**
 * A wavy lock of hair: thickest a third of the way along, tapering to a point. Each vertex gets an
 * `aT` attribute (0 at the root, 1 at the tip) so the hair shader knows how freely it may swing.
 */
export function lock(points: Vec3[], radius: number) {
  const geometry = taperedTube(
    points,
    radius,
    (t) => (t < 0.35 ? 0.7 + 0.3 * (t / 0.35) : 1 - 0.85 * ((t - 0.35) / 0.65) ** 1.5),
    LOCK_TUBULAR,
    LOCK_RADIAL,
  )
  const along = new Float32Array(geometry.attributes.position.count)
  along.forEach((_, i) => {
    along[i] = Math.floor(i / (LOCK_RADIAL + 1)) / LOCK_TUBULAR
  })
  geometry.setAttribute('aT', new Float32BufferAttribute(along, 1))
  return geometry
}

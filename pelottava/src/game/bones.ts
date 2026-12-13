import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Euler,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type Vec3 = [number, number, number]

// Helpers for building organic bone shapes procedurally. Every geometry they return is indexed and
// carries position, normal and uv attributes, so they can all be merged into a single draw call.

function boneTextures() {
  const size = 512
  const color = document.createElement('canvas')
  const bump = document.createElement('canvas')
  color.width = color.height = bump.width = bump.height = size
  const c = color.getContext('2d')!
  const b = bump.getContext('2d')!

  c.fillStyle = '#f2e4c4'
  c.fillRect(0, 0, size, size)
  b.fillStyle = '#808080'
  b.fillRect(0, 0, size, size)

  const blotch = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) => {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, fill)
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  // Faint tonal variation, like ivory-coloured filament.
  const tints = ['rgba(225,205,165,0.12)', 'rgba(255,250,235,0.14)']
  for (let i = 0; i < 160; i++) {
    blotch(c, Math.random() * size, Math.random() * size, 20 + Math.random() * 60, tints[i % tints.length])
  }

  // 3D-print layer lines.
  for (let y = 0; y < size; y += 4) {
    b.fillStyle = 'rgba(0,0,0,0.25)'
    b.fillRect(0, y, size, 1)
    c.fillStyle = 'rgba(200,180,140,0.08)'
    c.fillRect(0, y, size, 1)
  }

  const map = new CanvasTexture(color)
  map.colorSpace = SRGBColorSpace
  const bumpMap = new CanvasTexture(bump)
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

type Section = { z: number; y?: number; w: number; h: number }

/** Sweeps (super)elliptical cross-sections along +Z. Useful for skulls and other blobby bones. */
export function loft(sections: Section[], radial = 18, squareness = 2) {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const e = 2 / squareness
  sections.forEach((s, i) => {
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2
      const cos = Math.cos(a)
      const sin = Math.sin(a)
      positions.push(
        s.w * Math.sign(cos) * Math.abs(cos) ** e,
        (s.y ?? 0) + s.h * Math.sign(sin) * Math.abs(sin) ** e,
        s.z,
      )
      uvs.push(j / radial, i / (sections.length - 1))
    }
  })
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j
      const b = a + radial + 1
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** A tube through `points` whose thickness follows `taper(t)` from start (t = 0) to end (t = 1). */
export function taperedTube(
  points: Vec3[],
  radius: number,
  taper: (t: number) => number = () => 1,
  tubular = 20,
  radial = 7,
) {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
  const geometry = new TubeGeometry(curve, tubular, radius, radial, false)
  const position = geometry.attributes.position
  const center = new Vector3()
  const v = new Vector3()
  for (let i = 0; i <= tubular; i++) {
    curve.getPointAt(i / tubular, center)
    const k = taper(i / tubular)
    for (let j = 0; j <= radial; j++) {
      const index = i * (radial + 1) + j
      v.fromBufferAttribute(position, index).sub(center).multiplyScalar(k).add(center)
      position.setXYZ(index, v.x, v.y, v.z)
    }
  }
  geometry.computeVertexNormals()
  return geometry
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
  const face = new BufferGeometry()
  face.setAttribute('position', new Float32BufferAttribute(positions, 3))
  face.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  face.setIndex(indices)
  face.computeVertexNormals()

  const rim = new TubeGeometry(outline, 48, thickness / 2, 6, true)
  return mergeGeometries([face, rim])
}


export function place(
  geometry: BufferGeometry,
  position: Vec3 = [0, 0, 0],
  rotation: Vec3 = [0, 0, 0],
  scale: Vec3 = [1, 1, 1],
) {
  return geometry.applyMatrix4(
    new Matrix4().compose(
      new Vector3(...position),
      new Quaternion().setFromEuler(new Euler(...rotation)),
      new Vector3(...scale),
    ),
  )
}

export function merge(geometries: BufferGeometry[]) {
  const merged = mergeGeometries(geometries)
  geometries.forEach((g) => g.dispose())
  return merged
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

import type { Ref } from 'react'
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  DoubleSide,
  Float32BufferAttribute,
  LatheGeometry,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  SRGBColorSpace,
  SphereGeometry,
  SplineCurve,
  Vector2,
  Vector3,
  type Group,
} from 'three'
import { merge, place, taperedTube, type Vec3 } from './bones'

// A chubby, toy-like bat: an egg of a body with cupped ears, huge glowing orange eyes, stubby feet
// and scalloped wings. It faces +Z, with its wings spread along X.

const SKIN = '#56565f'
const EAR_INSIDE = '#25252b'
const MEMBRANE = '#3d3d46'
const CLAW = '#7a4a36'
const NOSE = '#131316'

// Colours are baked into the vertices, so each part of the bat is a single draw call.
const skinMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: DoubleSide })

function tint(geometry: BufferGeometry, color: string) {
  const { r, g, b } = new Color(color)
  const colors = Array.from({ length: geometry.attributes.position.count }, () => [r, g, b]).flat()
  return geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
}

const ball = (position: Vec3, scale: Vec3, detail = 12) =>
  place(new SphereGeometry(1, detail * 2, detail), position, [0, 0, 0], scale)

/** A pointed leaf shape standing on the origin, slightly flattened front to back. */
function ear(scale: number) {
  const outline = [
    [0.0001, 0],
    [0.075, 0.03],
    [0.105, 0.09],
    [0.1, 0.15],
    [0.065, 0.23],
    [0.025, 0.29],
    [0.0001, 0.325],
  ].map(([x, y]) => new Vector2(x, y))
  return place(new LatheGeometry(new SplineCurve(outline).getPoints(24), 24), [0, 0, 0], [0, 0, 0], [scale, scale, scale * 0.5])
}

const bodyGeometry = merge([
  tint(ball([0, 0, 0], [0.27, 0.29, 0.25], 18), SKIN),
  tint(ball([0, -0.005, 0.25], [0.026, 0.02, 0.02], 6), NOSE),
  ...[-1, 1].flatMap((side) => {
    const earAt = (geometry: BufferGeometry, up: number, forward: number) =>
      place(geometry, [side * (0.15 + up * 0.3), 0.19 + up, forward], [0, side * 0.15, -side * 0.3])
    return [
      tint(earAt(ear(1), 0, 0), SKIN),
      tint(earAt(ear(0.74), 0.04, 0.024), EAR_INSIDE),
      tint(ball([side * 0.12, -0.28, 0.03], [0.055, 0.06, 0.06], 8), SKIN),
    ]
  }),
])

// Like the pumpkins' faces, the eye is drawn around u = 0.25, which is the sphere's +Z side.
function eyeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const x = canvas.width / 4
  const y = canvas.height / 2
  const iris = ctx.createRadialGradient(x, y + 20, 20, x, y, 115)
  iris.addColorStop(0, '#ffc21a')
  iris.addColorStop(0.55, '#ff8a0a')
  iris.addColorStop(1, '#c93a00')
  ctx.fillStyle = iris
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const dot = (dx: number, dy: number, radius: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x + dx, y + dy, radius, 0, Math.PI * 2)
    ctx.fill()
  }
  dot(0, 0, 42, '#080505')
  dot(14, -18, 12, '#ffffff')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const eyeMap = eyeTexture()
const eyeMat = new MeshStandardMaterial({
  map: eyeMap,
  emissive: '#ffffff',
  emissiveMap: eyeMap,
  emissiveIntensity: 0.8,
  roughness: 0.15,
})

const eyesGeometry = merge(
  [-1, 1].map((side) =>
    // Turned a little towards the nose, for a slightly cross-eyed stare.
    place(new SphereGeometry(1, 24, 16), [side * 0.108, 0.07, 0.185], [-0.15, side * 0.1, 0], [0.098, 0.102, 0.075]),
  ),
)

// The wing's fingers fan out from its wrist. Each is [bend, end]; the last two run along the body.
const WRIST: Vec3 = [0.25, 0.24, 0]
const SHOULDER: Vec3 = [0, 0, 0]
const FINGERS: [Vec3, Vec3][] = [
  [[0.46, 0.34, 0], [0.72, 0.2, 0]],
  [[0.46, 0.2, 0], [0.56, -0.06, 0]],
  [[0.34, 0.08, 0], [0.34, -0.2, 0]],
  [[0.2, 0.04, 0], [0.12, -0.25, 0]],
  [[0.1, 0.06, 0], [-0.03, -0.13, 0]],
  [[0.14, 0.17, 0], SHOULDER],
]

/** The skin stretched between two fingers, billowing backwards and scalloped along its free edge. */
function webbing(from: QuadraticBezierCurve3, to: QuadraticBezierCurve3, scallop: number) {
  const across = 8
  const along = 8
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const a = new Vector3()
  const b = new Vector3()
  for (let i = 0; i <= across; i++) {
    const t = i / across
    const sag = 4 * t * (1 - t)
    for (let j = 0; j <= along; j++) {
      const s = (j / along) * (1 - scallop * sag)
      from.getPoint(s, a)
      to.getPoint(s, b)
      a.lerp(b, t)
      positions.push(a.x, a.y, a.z - 0.045 * sag * s)
      uvs.push(t, s)
      if (i < across && j < along) {
        const k = i * (along + 1) + j
        indices.push(k, k + 1, k + along + 1, k + 1, k + along + 2, k + along + 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const fingerCurves = FINGERS.map(
  ([bend, end]) => new QuadraticBezierCurve3(new Vector3(...WRIST), new Vector3(...bend), new Vector3(...end)),
)

/** The wing on the +X side, hinged at the origin. */
const wingGeometry = merge([
  ...fingerCurves.slice(1).map((curve, i) =>
    // The innermost panel meets the body, so its edge stays straight.
    tint(webbing(fingerCurves[i], curve, i === FINGERS.length - 2 ? 0 : 0.22), MEMBRANE),
  ),
  ...fingerCurves.slice(0, 4).map((curve, i) =>
    tint(
      taperedTube(curve.getPoints(6).map((p) => p.toArray()), i === 0 ? 0.024 : 0.015, (t) => 1 - 0.8 * t, 12, 6),
      SKIN,
    ),
  ),
  tint(taperedTube([SHOULDER, [0.14, 0.11, 0], WRIST], 0.032, (t) => 1.1 - 0.3 * t, 10, 8), SKIN),
  tint(ball(WRIST, [0.028, 0.028, 0.028], 6), SKIN),
  tint(place(new ConeGeometry(0.02, 0.09, 8), [0.24, 0.295, 0.005], [0, 0, 0.25]), CLAW),
])

/** `wings` receives a group whose two children are the right and left wing, hinged at the shoulder. */
export function Bat({ wings }: { wings?: Ref<Group> }) {
  return (
    <>
      <mesh geometry={bodyGeometry} material={skinMat} />
      <mesh geometry={eyesGeometry} material={eyeMat} />
      <group ref={wings}>
        {[1, -1].map((side) => (
          <group key={side} position={[side * 0.23, 0.03, -0.04]}>
            <mesh geometry={wingGeometry} material={skinMat} scale-x={side} />
          </group>
        ))}
      </group>
    </>
  )
}

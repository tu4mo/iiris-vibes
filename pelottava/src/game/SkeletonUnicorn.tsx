import { useFrame } from '@react-three/fiber'
import { useRef, type ReactNode, type RefObject } from 'react'
import {
  BoxGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  LatheGeometry,
  MathUtils,
  MeshBasicMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Group,
  type Object3D,
  type PointLight,
} from 'three'
import { boneMat, bonePlate, lock, longBone, loft, merge, place, taperedTube, type Vec3 } from './bones'
import { Hair } from './Hair'
import { player } from './state'

export type Motion = {
  /** Signed ground speed in units per second (negative when backing up). */
  speed: number
  airborne: boolean
  /** 0..1, how hard the unicorn is roaring. */
  roar: number
  /** 0..1, how far the neck is lowered to eat. */
  graze: number
  /** 0..1, how wide the jaw is open while chewing. */
  chew: number
  /** 0..1, how far the head dips to follow the food down as it gets eaten. */
  dip: number
}

type Gait = {
  phase: number
  stride: number
  tuck: number
}

// A chunky, toy-like skeleton unicorn with a glossy magenta mane and tail.
// The unicorn faces +Z with its hooves on y = 0.

const socketMat = new MeshBasicMaterial({ color: '#0a0606' })
const pupilMat = new MeshBasicMaterial({ color: '#ff2a12', toneMapped: false })

const HEAD_PITCH = 0.3

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

// ---------------------------------------------------------------------------------------------
// Body: knobbly spine, hoop ribs, hip block, shoulders and neck, plus the neck mane.
// ---------------------------------------------------------------------------------------------

const neckCurve = new CatmullRomCurve3(
  [
    [0, 1.45, 0.5],
    [0, 1.72, 0.62],
    [0, 1.96, 0.72],
    [0, 2.16, 0.8],
  ].map((p) => new Vector3(...p)),
)
const neckPoints = neckCurve.getSpacedPoints(5)
const headPosition = add(neckPoints[neckPoints.length - 1].toArray(), [0, 0.06, 0.05])
// The neck, its mane and the head pivot here to reach down to the ground.
const neckBase = neckPoints[0].toArray()
const GRAZE_ANGLE = 1.55

function buildBody() {
  const parts: BufferGeometry[] = []

  // Spine: chunky vertebrae, each with a rounded knob on top.
  for (let i = 0; i < 10; i++) {
    const z = -0.66 + i * 0.13
    const y = 1.42 + 0.03 * Math.sin((i / 9) * Math.PI)
    parts.push(
      place(new SphereGeometry(0.085, 14, 10), [0, y, z], [0, 0, 0], [1, 0.9, 0.85]),
      place(new SphereGeometry(0.055, 12, 8), [0, y + 0.08, z - 0.01]),
    )
  }

  // Thick hoop ribs, open underneath.
  const ribs = [
    { z: 0.36, r: 0.29 },
    { z: 0.2, r: 0.31 },
    { z: 0.04, r: 0.315 },
    { z: -0.12, r: 0.305 },
    { z: -0.28, r: 0.28 },
  ]
  for (const { z, r } of ribs) {
    const gap = 0.32 * Math.PI
    const rib = new TorusGeometry(r, 0.065, 12, 32, Math.PI * 2 - gap).rotateZ(1.5 * Math.PI + gap / 2)
    parts.push(place(rib, [0, 1.42 - r + 0.02, z], [0, 0, 0], [0.9, 1, 1.3]))
  }

  // Hip block and the sockets the hind legs hang from.
  parts.push(
    loft(
      [
        { z: -0.84, y: 1.37, w: 0.005, h: 0.005 },
        { z: -0.8, y: 1.37, w: 0.15, h: 0.11 },
        { z: -0.68, y: 1.4, w: 0.25, h: 0.16 },
        { z: -0.52, y: 1.42, w: 0.27, h: 0.16 },
        { z: -0.42, y: 1.43, w: 0.2, h: 0.12 },
        { z: -0.38, y: 1.43, w: 0.005, h: 0.005 },
      ],
      20,
      2.4,
    ),
  )

  for (const side of [1, -1]) {
    // Shoulder blade.
    parts.push(
      bonePlate(
        [
          [side * 0.2, 1.62, 0.36],
          [side * 0.22, 1.36, 0.5],
          [side * 0.23, 1.3, 0.44],
          [side * 0.21, 1.55, 0.24],
        ],
        0.06,
      ),
    )
  }

  // Breastbone knob at the front of the chest.
  parts.push(place(new SphereGeometry(0.1, 14, 10), [0, 1.2, 0.55], [0, 0, 0], [1, 1.1, 0.9]))

  return merge(parts)
}

function buildNeck() {
  return merge(neckPoints.map((p) => place(new SphereGeometry(0.1, 14, 10), p.toArray(), [0, 0, 0], [1, 0.85, 0.9])))
}

function buildNeckMane() {
  const parts: BufferGeometry[] = []
  neckPoints.forEach((p, i) => {
    const crest = add(p.toArray(), [0, 0.06, -0.08])
    const w = 0.04 * Math.sin(i * 1.3)
    const radius = 0.05 + i * 0.004
    for (const side of [1, -1]) {
      parts.push(
        lock(
          [
            crest,
            add(crest, [side * 0.09, 0, -0.1]),
            add(crest, [side * 0.16, -0.13, -0.13 + w]),
            add(crest, [side * 0.19, -0.28, -0.09 - w]),
            add(crest, [side * 0.17, -0.42, -0.14 + w]),
            add(crest, [side * 0.2, -0.54, -0.08]),
          ],
          radius,
        ),
      )
    }
    // Volume along the crest itself.
    parts.push(lock([crest, add(crest, [0, 0.07, -0.06]), add(crest, [0, 0.05, -0.15]), add(crest, [0, -0.02, -0.19])], 0.06))
  })
  return merge(parts)
}

// ---------------------------------------------------------------------------------------------
// Head, in head space: the face points along +Z.
// ---------------------------------------------------------------------------------------------

function twistedHorn(length: number, radius: number) {
  const geometry = new ConeGeometry(radius, length, 24, 48)
  const position = geometry.attributes.position
  const v = new Vector3()
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i)
    const h = (v.y + length / 2) / length
    const k = 1 + 0.2 * Math.sin(2 * Math.atan2(v.z, v.x) + h * 30)
    position.setXYZ(i, v.x * k, v.y, v.z * k)
  }
  geometry.computeVertexNormals()
  return geometry.translate(0, length / 2, 0)
}

function buildSkull() {
  const parts: BufferGeometry[] = [
    loft(
      [
        { z: -0.2, y: 0.02, w: 0.005, h: 0.005 },
        { z: -0.18, y: 0.02, w: 0.12, h: 0.13 },
        { z: -0.08, y: 0.02, w: 0.2, h: 0.2 },
        { z: 0.05, y: 0.0, w: 0.21, h: 0.2 },
        { z: 0.15, y: -0.03, w: 0.18, h: 0.17 },
        { z: 0.26, y: -0.06, w: 0.15, h: 0.14 },
        { z: 0.36, y: -0.08, w: 0.13, h: 0.12 },
        { z: 0.43, y: -0.09, w: 0.125, h: 0.11 },
        { z: 0.48, y: -0.09, w: 0.1, h: 0.085 },
        { z: 0.5, y: -0.09, w: 0.005, h: 0.005 },
      ],
      24,
      2.2,
    ),
  ]
  for (const side of [1, -1]) {
    parts.push(
      // Thick rim around the big round eye socket.
      place(new TorusGeometry(0.08, 0.026, 10, 24), [side * 0.17, 0.04, 0.1], [0, side * 1.1, 0]),
      // Cheekbone ridge.
      taperedTube([[side * 0.17, -0.06, 0.08], [side * 0.15, -0.11, 0.22], [side * 0.11, -0.13, 0.34]], 0.035, (t) => 1 - t * 0.5, 12, 8),
      // Pointed ear.
      place(new ConeGeometry(0.075, 0.22, 12), [side * 0.11, 0.24, -0.08], [-0.25, 0, -side * 0.35], [1, 1, 0.6]),
    )
    for (const x of [0.03, 0.07]) {
      parts.push(place(new BoxGeometry(0.032, 0.05, 0.035), [side * x, -0.18, 0.38 - x * 0.6]))
    }
  }
  return merge(parts)
}

function buildJaw() {
  const parts: BufferGeometry[] = [
    loft(
      [
        { z: -0.06, y: -0.05, w: 0.005, h: 0.005 },
        { z: -0.04, y: -0.05, w: 0.13, h: 0.07 },
        { z: 0.1, y: -0.09, w: 0.13, h: 0.06 },
        { z: 0.28, y: -0.08, w: 0.11, h: 0.05 },
        { z: 0.4, y: -0.06, w: 0.09, h: 0.045 },
        { z: 0.43, y: -0.06, w: 0.005, h: 0.005 },
      ],
      18,
      2.2,
    ),
  ]
  for (const side of [1, -1]) {
    for (const x of [0.025, 0.06]) {
      parts.push(place(new BoxGeometry(0.03, 0.045, 0.032), [side * x, -0.02, 0.36 - x * 0.6]))
    }
  }
  return merge(parts)
}

function buildHeadMane() {
  const parts: BufferGeometry[] = []
  for (const side of [1, -1]) {
    parts.push(
      lock(
        [
          [side * 0.03, 0.2, -0.02],
          [side * 0.1, 0.25, -0.12],
          [side * 0.18, 0.12, -0.22],
          [side * 0.21, -0.05, -0.22],
          [side * 0.23, -0.25, -0.3],
          [side * 0.2, -0.42, -0.25],
        ],
        0.075,
      ),
      lock(
        [
          [side * 0.02, 0.18, -0.12],
          [side * 0.08, 0.2, -0.24],
          [side * 0.14, 0.04, -0.32],
          [side * 0.12, -0.16, -0.36],
          [side * 0.16, -0.36, -0.4],
        ],
        0.065,
      ),
    )
  }
  // Forelock curling over the brow, and a curl on the crown.
  parts.push(
    lock([[0, 0.21, -0.02], [0.04, 0.28, 0.06], [0.1, 0.25, 0.14], [0.15, 0.16, 0.15], [0.14, 0.08, 0.1]], 0.06),
    lock([[-0.02, 0.2, -0.06], [-0.06, 0.3, 0.0], [-0.11, 0.26, 0.08], [-0.15, 0.17, 0.05]], 0.055),
  )
  return merge(parts)
}

const bodyGeometry = buildBody()
const neckGeometry = buildNeck()
const neckManeGeometry = buildNeckMane()
const skullGeometry = buildSkull()
const jawGeometry = buildJaw()
const headManeGeometry = buildHeadMane()
const hornGeometry = twistedHorn(0.5, 0.075)

// ---------------------------------------------------------------------------------------------
// Tail: a bony stub with a cascade of hair.
// ---------------------------------------------------------------------------------------------

function buildTailHair() {
  const parts: BufferGeometry[] = []
  for (let k = 0; k < 5; k++) {
    const x = (k - 2) * 0.04
    const w = 0.04 * Math.sin(k * 2.1)
    parts.push(
      lock(
        [
          [x, 0, -0.05],
          [x * 1.5, 0.1, -0.16],
          [x * 2, 0.02, -0.27 + w],
          [x * 2.2, -0.2, -0.25 - w],
          [x * 2, -0.4, -0.3 + w],
          [x * 2.4, -0.6, -0.24],
          [x * 2, -0.75, -0.28 - w],
        ],
        0.07,
      ),
    )
  }
  return merge(parts)
}

const tailBoneGeometry = merge([
  place(new SphereGeometry(0.07, 12, 8), [0, 0, 0]),
  place(new SphereGeometry(0.06, 12, 8), [0, 0.02, -0.08]),
])
const tailHairGeometry = buildTailHair()

// ---------------------------------------------------------------------------------------------
// Legs: chains of jointed bones. Each joint rotates about X; positive swings the end backwards.
// ---------------------------------------------------------------------------------------------

type Segment = {
  geometry: BufferGeometry
  length: number
  rest: number
  extra?: BufferGeometry
}

const knob = (radius: number, position: Vec3 = [0, 0, 0]) => place(new SphereGeometry(radius, 14, 10), position)

const hoofGeometry = new LatheGeometry(
  [
    [0.0, -0.11],
    [0.12, -0.11],
    [0.135, -0.095],
    [0.125, -0.06],
    [0.095, -0.02],
    [0.07, 0.0],
    [0.0, 0.0],
  ].map(([r, y]) => new Vector2(r, y)),
  20,
)

const pastern = (): Segment => ({
  geometry: longBone(0.1, 0.06),
  length: 0.1,
  rest: -0.4,
  extra: knob(0.075),
})

const hoof = (): Segment => ({ geometry: hoofGeometry, length: 0.11, rest: 0.4 })

const frontLeg: Segment[] = [
  { geometry: longBone(0.4, 0.085), length: 0.4, rest: 0.25, extra: knob(0.12) },
  { geometry: longBone(0.4, 0.072), length: 0.4, rest: -0.25, extra: knob(0.095, [0, 0, -0.02]) },
  { geometry: longBone(0.3, 0.062), length: 0.3, rest: 0, extra: knob(0.09) },
  pastern(),
  hoof(),
]

const hindLeg: Segment[] = [
  { geometry: longBone(0.42, 0.09), length: 0.42, rest: -0.35, extra: knob(0.13) },
  { geometry: longBone(0.4, 0.072), length: 0.4, rest: 0.85, extra: knob(0.095, [0, 0, 0.02]) },
  {
    geometry: longBone(0.36, 0.062),
    length: 0.36,
    rest: -0.5,
    extra: merge([knob(0.09), knob(0.06, [0, 0.05, -0.07])]),
  },
  pastern(),
  hoof(),
]

type Pose = (gait: Gait, phase: number) => number[]

const frontPose: Pose = ({ stride, tuck }, p) => {
  const swing = Math.sin(p) * stride
  const lift = Math.max(0, -Math.cos(p)) * stride
  const walk = [swing * 0.9, lift * 0.3, lift * 2.0, lift * 1.0, 0]
  const tucked = [-0.6, 0.2, 1.7, 0.6, 0]
  return walk.map((a, i) => MathUtils.lerp(a, tucked[i], tuck))
}

const hindPose: Pose = ({ stride, tuck }, p) => {
  const swing = Math.sin(p) * stride
  const lift = Math.max(0, -Math.cos(p)) * stride
  const walk = [swing * 0.8, lift * 0.7, -lift * 1.3, lift * 1.0, 0]
  const tucked = [-0.3, 0.5, -1.0, 0.6, 0]
  return walk.map((a, i) => MathUtils.lerp(a, tucked[i], tuck))
}

function Leg({
  position,
  segments,
  pose,
  offset,
  gait,
}: {
  position: Vec3
  segments: Segment[]
  pose: Pose
  offset: number
  gait: RefObject<Gait>
}) {
  const joints = useRef<(Group | null)[]>([])

  useFrame(() => {
    const angles = pose(gait.current, gait.current.phase + offset)
    joints.current.forEach((joint, i) => {
      if (joint) joint.rotation.x = segments[i].rest + angles[i]
    })
  })

  let chain: ReactNode = null
  for (let i = segments.length - 1; i >= 0; i--) {
    const s = segments[i]
    chain = (
      <group
        ref={(el) => {
          joints.current[i] = el
        }}
        position-y={i === 0 ? 0 : -segments[i - 1].length}
      >
        <mesh geometry={s.geometry} material={boneMat} castShadow />
        {s.extra && <mesh geometry={s.extra} material={boneMat} castShadow />}
        {chain}
      </group>
    )
  }
  return <group position={position}>{chain}</group>
}

// ---------------------------------------------------------------------------------------------

function Head({ motion }: { motion: RefObject<Motion> }) {
  const jaw = useRef<Group>(null)
  const eyeLight = useRef<PointLight>(null)
  const mouth = useRef<Object3D>(null)

  useFrame(({ clock }) => {
    mouth.current!.getWorldPosition(player.mouth)
    const { roar, chew } = motion.current
    const t = clock.elapsedTime
    jaw.current!.rotation.x = roar * 0.5 + chew * 0.4 + Math.max(0, Math.sin(t * 1.3)) * 0.03
    eyeLight.current!.intensity = roar * (15 + Math.sin(t * 13) * 3)
  })

  return (
    <group>
      <mesh geometry={skullGeometry} material={boneMat} castShadow />
      <Hair geometry={headManeGeometry} stiffness={18} />
      {[-1, 1].map((side) => {
        const normal = new Vector3(side * 0.89, 0, 0.45)
        return (
          <group key={side} position={[side * 0.17, 0.04, 0.1]}>
            <mesh material={socketMat} position-x={-side * 0.01}>
              <sphereGeometry args={[0.08, 16, 12]} />
            </mesh>
            {/* Bony eyeball staring out of the socket, with an ember for a pupil. */}
            <mesh material={boneMat}>
              <sphereGeometry args={[0.058, 16, 12]} />
            </mesh>
            <mesh material={pupilMat} position={normal.multiplyScalar(0.052).toArray()}>
              <sphereGeometry args={[0.02, 10, 8]} />
            </mesh>
          </group>
        )
      })}
      {/* Nostrils. */}
      {[-1, 1].map((side) => (
        <mesh key={side} material={socketMat} position={[side * 0.05, -0.06, 0.47]} scale={[0.022, 0.03, 0.03]}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
      ))}
      <pointLight ref={eyeLight} color="#ff2a12" distance={2.5} decay={1.5} position={[0, 0.04, 0.8]} />
      <object3D ref={mouth} position={[0, -0.12, 0.38]} />
      <group ref={jaw} position={[0, -0.14, 0]}>
        <mesh geometry={jawGeometry} material={boneMat} castShadow />
      </group>
      <mesh geometry={hornGeometry} material={boneMat} castShadow position={[0, 0.19, 0.1]} rotation-x={0.4} />
    </group>
  )
}

export function SkeletonUnicorn({ motion }: { motion: RefObject<Motion> }) {
  const body = useRef<Group>(null)
  const head = useRef<Group>(null)
  const neck = useRef<Group>(null)
  const tail = useRef<Group>(null)
  const gait = useRef<Gait>({ phase: 0, stride: 0, tuck: 0 })

  useFrame(({ clock }, dt) => {
    const { speed, airborne, roar, graze, dip } = motion.current
    const g = gait.current
    const t = clock.elapsedTime

    g.phase += speed * dt * 2.2
    g.stride = MathUtils.damp(g.stride, Math.min(Math.abs(speed) * 0.05, 0.6), 8, dt)
    g.tuck = MathUtils.damp(g.tuck, airborne ? 1 : 0, 10, dt)

    // Two bounces per stride, without the sharp kink of abs(sin) that jolts the hair.
    const bob = (1 - Math.cos(g.phase * 2)) * 0.5 * g.stride * 0.1
    body.current!.position.y = bob + Math.sin(t * 1.5) * 0.012
    body.current!.rotation.x = Math.cos(g.phase * 2) * g.stride * 0.03 - roar * 0.2 + graze * 0.15

    const calm = 1 - Math.min(Math.abs(speed) / 6, 1)
    neck.current!.rotation.x = graze * GRAZE_ANGLE
    head.current!.rotation.x = HEAD_PITCH - roar * 0.6 + graze * 0.05 - dip * 0.5 + Math.sin(g.phase * 2) * g.stride * 0.08
    head.current!.rotation.y = Math.sin(t * 0.6) * 0.25 * calm * (1 - graze)

    tail.current!.rotation.x = -g.stride * 0.5
    tail.current!.rotation.y = Math.sin(t * 2.2) * (0.12 + g.stride * 0.2)
  })

  return (
    <group ref={body}>
      <mesh geometry={bodyGeometry} material={boneMat} castShadow />
      <group ref={neck} position={neckBase}>
        <group position={neckBase.map((v) => -v) as Vec3}>
          <mesh geometry={neckGeometry} material={boneMat} castShadow />
          <Hair geometry={neckManeGeometry} stiffness={14} />
          <group ref={head} position={headPosition} scale={1.35}>
            <Head motion={motion} />
          </group>
        </group>
      </group>

      <group ref={tail} position={[0, 1.44, -0.8]}>
        <mesh geometry={tailBoneGeometry} material={boneMat} castShadow />
        <Hair geometry={tailHairGeometry} position-z={-0.06} stiffness={9} damping={2} drag={0.11} lift={0.045} />
      </group>

      {/* Trot: diagonal leg pairs move together. */}
      <Leg position={[-0.2, 1.28, 0.45]} segments={frontLeg} pose={frontPose} offset={0} gait={gait} />
      <Leg position={[0.2, 1.28, 0.45]} segments={frontLeg} pose={frontPose} offset={Math.PI} gait={gait} />
      <Leg position={[-0.21, 1.31, -0.55]} segments={hindLeg} pose={hindPose} offset={Math.PI} gait={gait} />
      <Leg position={[0.21, 1.31, -0.55]} segments={hindLeg} pose={hindPose} offset={0} gait={gait} />

      {/* Soft moonlit key light so the figure reads against the dark night. */}
      <pointLight color="#fff1dc" intensity={4} distance={7} decay={1.2} position={[0, 3.3, 1.6]} />
    </group>
  )
}

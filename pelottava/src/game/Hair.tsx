import { useFrame, type ThreeElements } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  RGBADepthPacking,
  Vector3,
  type BufferGeometry,
  type Mesh,
  type WebGLProgramParametersWithUniforms,
} from 'three'

type SwayUniforms = {
  uSway: { value: Vector3 }
  uTime: { value: number }
  uFlutter: { value: number }
}

// Bends each vertex by the simulated sway, weighted towards the tip, plus a gentle ripple.
function injectSway(uniforms: SwayUniforms) {
  return (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aT;
        uniform vec3 uSway;
        uniform float uTime;
        uniform float uFlutter;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayWeight = pow(aT, 1.2);
        transformed += uSway * swayWeight;
        // Ripple travelling down each lock; it whips faster and wider at speed.
        float rate = 2.0 + uFlutter * 8.0;
        transformed += vec3(
          sin(uTime * rate + position.y * 7.0 + position.z * 3.0 - aT * 6.0),
          sin(uTime * rate * 1.3 + position.x * 6.0 - aT * 5.0) * 0.5,
          cos(uTime * rate * 0.8 + position.y * 5.0 + position.x * 4.0 - aT * 6.0)
        ) * (0.04 + uFlutter * 0.08) * swayWeight;`,
      )
  }
}

function hairMaterials() {
  const uniforms: SwayUniforms = { uSway: { value: new Vector3() }, uTime: { value: 0 }, uFlutter: { value: 0 } }
  const material = new MeshPhysicalMaterial({
    color: '#c8105a',
    emissive: '#2a0012',
    roughness: 0.28,
    metalness: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    sheen: 0.6,
    sheenColor: '#ff6fa8',
  })
  material.onBeforeCompile = injectSway(uniforms)
  // The shadow pass needs the same bend, or the shadow would stay frozen in place.
  const depthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  depthMaterial.onBeforeCompile = injectSway(uniforms)
  // Reached through the mesh each frame, as React's rules don't allow mutating a memoized value directly.
  material.userData.sway = uniforms
  return { material, depthMaterial }
}

type HairProps = Omit<ThreeElements['mesh'], 'geometry' | 'material'> & {
  geometry: BufferGeometry
  /** How hard the hair springs back to rest. Lower is floppier. */
  stiffness: number
  damping?: number
  /** How far the hair streams back per unit of speed. */
  drag?: number
  /** How much the hair lifts per unit of speed, as if caught by the wind. */
  lift?: number
}

/** How strongly the hair lags behind sudden changes of motion. */
const INERTIA = 0.07
const MAX_SWAY = 1.2
const FULL_FLUTTER_SPEED = 15
const MAX_ACCELERATION = 40
const STEP = 1 / 120

const anchor = new Vector3()
const velocity = new Vector3()
const rawVelocity = new Vector3()
const acceleration = new Vector3()
const target = new Vector3()
const force = new Vector3()
const a = new Vector3()
const b = new Vector3()

/**
 * Hair with springy secondary motion. It follows how the mesh's own origin moves through the world,
 * so a lock attached to the head also swings when only the head turns.
 */
export function Hair({
  geometry,
  stiffness,
  damping = 2.6,
  drag = 0.08,
  lift = 0.03,
  ...props
}: HairProps) {
  const mesh = useRef<Mesh>(null)
  const { material, depthMaterial } = useMemo(() => hairMaterials(), [])
  const sim = useRef({
    initialized: false,
    previous: new Vector3(),
    velocity: new Vector3(),
    acceleration: new Vector3(),
    offset: new Vector3(),
    offsetVelocity: new Vector3(),
  })

  useEffect(
    () => () => {
      material.dispose()
      depthMaterial.dispose()
    },
    [material, depthMaterial],
  )

  useFrame(({ clock }, rawDt) => {
    const m = mesh.current!
    const s = sim.current
    const dt = Math.min(rawDt, 1 / 30)
    m.getWorldPosition(anchor)
    if (!s.initialized || dt === 0) {
      s.previous.copy(anchor)
      s.initialized = true
      return
    }

    // Frame-to-frame differences are noisy (uneven frame times, the trot's bob), so smooth the
    // anchor's velocity and acceleration before the hair reacts to them.
    rawVelocity.subVectors(anchor, s.previous).divideScalar(dt)
    s.previous.copy(anchor)
    velocity.copy(s.velocity)
    s.velocity.lerp(rawVelocity, 1 - Math.exp(-12 * dt))
    acceleration.subVectors(s.velocity, velocity).divideScalar(dt).clampLength(0, MAX_ACCELERATION)
    s.acceleration.lerp(acceleration, 1 - Math.exp(-10 * dt))

    // Damped spring towards streaming back against the motion, kicked by the anchor's acceleration.
    const groundSpeed = Math.hypot(s.velocity.x, s.velocity.z)
    target
      .copy(s.velocity)
      .multiplyScalar(-drag)
      .add(a.set(0, groundSpeed * lift, 0))
      .addScaledVector(s.acceleration, -INERTIA)
    // Integrate in fixed small steps so the result doesn't depend on the frame rate.
    for (let left = dt; left > 1e-6; left -= STEP) {
      const h = Math.min(STEP, left)
      force
        .subVectors(target, s.offset)
        .multiplyScalar(stiffness)
        .addScaledVector(s.offsetVelocity, -damping)
      s.offsetVelocity.addScaledVector(force, h)
      s.offset.addScaledVector(s.offsetVelocity, h)
    }
    // At the swing limit, stop pushing outwards instead of buzzing against the clamp.
    if (s.offset.length() > MAX_SWAY) {
      s.offset.setLength(MAX_SWAY)
      a.copy(s.offset).normalize()
      const outward = s.offsetVelocity.dot(a)
      if (outward > 0) s.offsetVelocity.addScaledVector(a, -outward)
    }

    // The shader works in the mesh's local space, so convert the world-space offset.
    m.worldToLocal(a.copy(anchor).add(s.offset))
    m.worldToLocal(b.copy(anchor))
    const uniforms = (m.material as MeshPhysicalMaterial).userData.sway as SwayUniforms
    uniforms.uSway.value.subVectors(a, b)
    uniforms.uTime.value = clock.elapsedTime
    uniforms.uFlutter.value = Math.min(groundSpeed / FULL_FLUTTER_SPEED, 1)
  })

  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      customDepthMaterial={depthMaterial}
      castShadow
      {...props}
    />
  )
}

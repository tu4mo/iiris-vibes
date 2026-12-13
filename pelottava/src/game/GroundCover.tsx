import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  BufferGeometry,
  Color,
  DodecahedronGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Euler,
  Matrix4,
  MeshStandardMaterial,
  Vector2,
  Vector3,
  type Material,
} from 'three'
import { SHAPES } from './collision'
import { CHUNK_SIZE, GRAVE_MOUND, mulberry32, type Prop } from './layout'
import { player } from './state'
import { grassiness } from './terrain'

const BLADES_PER_TUFT = 7
const BLADE_SEGMENTS = 4

/** A clump of curved, tapering blades. `uv.y` runs from 0 at the root to 1 at the tip. */
function tuftGeometry() {
  const rand = mulberry32(7)
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const root = new Color('#0b100a')
  const tips = [new Color('#5e5a34'), new Color('#3f4a28'), new Color('#6b5a36')]
  const color = new Color()
  for (let b = 0; b < BLADES_PER_TUFT; b++) {
    const yaw = rand() * Math.PI * 2
    const spread = rand() * 0.12
    const height = 0.3 + rand() * 0.35
    const width = 0.025 + rand() * 0.02
    const lean = 0.1 + rand() * 0.3
    const tip = tips[b % tips.length]
    const dirX = Math.sin(yaw)
    const dirZ = Math.cos(yaw)
    // Each blade is a flat strip facing sideways to its lean, ending in a point.
    const sideX = dirZ
    const sideZ = -dirX
    const base = positions.length / 3
    for (let s = 0; s <= BLADE_SEGMENTS; s++) {
      const t = s / BLADE_SEGMENTS
      const out = spread + lean * height * t * t
      const half = s === BLADE_SEGMENTS ? 0 : width * (1 - t * 0.85)
      const x = dirX * out
      const z = dirZ * out
      const y = height * t
      positions.push(x - sideX * half, y, z - sideZ * half, x + sideX * half, y, z + sideZ * half)
      uvs.push(0, t, 1, t)
      color.lerpColors(root, tip, Math.pow(t, 0.8))
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b)
      if (s < BLADE_SEGMENTS) {
        const a = base + s * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  // Upward normals light the blades like the ground beneath them, instead of flickering per blade.
  geometry.setAttribute(
    'normal',
    new Float32BufferAttribute(Array.from({ length: positions.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3),
  )
  geometry.setIndex(indices)
  return geometry
}

/** A flat, pointed leaf lying in the XZ plane. */
function leafGeometry() {
  const geometry = new BufferGeometry()
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([0, 0, -0.1, -0.05, 0.012, -0.01, 0, 0.004, 0.09, 0.05, 0.012, -0.01], 3),
  )
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.computeVertexNormals()
  return geometry
}

const wind = {
  uTime: { value: 0 },
  uPlayer: { value: player.position },
  uWindDir: { value: new Vector2(0.9, 0.45).normalize() },
}

const grassMat = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.9 })
grassMat.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, wind)
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform vec3 uPlayer;
      uniform vec2 uWindDir;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      // Sway in gusts of wind, and part around the unicorn's hooves.
      vec3 tuftOrigin = (modelMatrix * instanceMatrix[3]).xyz;
      float bend = uv.y * uv.y;
      float gust = sin(uTime * 1.1 + tuftOrigin.x * 0.19 + tuftOrigin.z * 0.11) * 0.5 + 0.5;
      float flutter = sin(uTime * 4.3 + tuftOrigin.x * 1.7 + tuftOrigin.z * 1.3 + position.x * 9.0);
      vec2 sway = uWindDir * (0.05 + gust * gust * 0.2 + flutter * 0.03);
      vec2 away = tuftOrigin.xz - uPlayer.xz;
      float distance = max(length(away), 0.001);
      float trampled = (1.0 - smoothstep(0.4, 1.6, distance)) * (1.0 - smoothstep(0.3, 0.8, uPlayer.y));
      sway += away / distance * trampled * 0.45;
      vec3 grassOffset = vec3(sway.x, -length(sway) * 0.45, sway.y) * bend;`,
    )
    // Add the sway after instancing, so it is in world units whatever the tuft's size and turn.
    .replace(
      '#include <project_vertex>',
      `vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
      mvPosition.xyz += grassOffset;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`,
    )
}

/** Advances the grass wind each frame. Render once. */
export function GrassWind() {
  useFrame(({ clock }) => {
    wind.uTime.value = clock.elapsedTime
  })
  return null
}

const pebbleMat = new MeshStandardMaterial({ roughness: 0.95, flatShading: true })
const leafMat = new MeshStandardMaterial({ roughness: 0.85, side: DoubleSide })

const tuft = tuftGeometry()
const pebble = new DodecahedronGeometry(1, 0)
const leaf = leafGeometry()

// Bare ground kept around each prop beyond its collision footprint, and around (non-solid) pumpkins.
const CLEARANCE = 0.07
const PUMPKIN_RADIUS = 0.53

const LEAF_COLORS = ['#6a2c0e', '#8a4212', '#3e2511', '#704d1b', '#4f1a0c'].map((c) => new Color(c))

type Placement = {
  x: number
  z: number
  y?: number
  yaw: number
  tilt?: number
  scale: [number, number, number]
  color: Color
}

function instanced(geometry: BufferGeometry, material: Material, placements: Placement[]) {
  const mesh = new InstancedMesh(geometry, material, placements.length)
  const matrix = new Matrix4()
  const euler = new Euler()
  const size = new Vector3()
  placements.forEach((p, i) => {
    const tilt = p.tilt ?? 0
    matrix
      .makeRotationFromEuler(euler.set(tilt, p.yaw, tilt * 0.5, 'YXZ'))
      .scale(size.set(...p.scale))
      .setPosition(p.x, p.y ?? 0, p.z)
    mesh.setMatrixAt(i, matrix)
    mesh.setColorAt(i, p.color)
  })
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  return mesh
}

/** Grass tufts, pebbles and fallen leaves for one chunk, kept clear of the chunk's props. */
export function GroundCover({ cx, cz, props }: { cx: number; cz: number; props: Prop[] }) {
  const meshes = useMemo(() => {
    const rand = mulberry32(cx * 92821 + cz * 68917 + 5)
    const anywhere = () => ({ x: (cx + rand() - 0.5) * CHUNK_SIZE, z: (cz + rand() - 0.5) * CHUNK_SIZE })

    // Circles of bare ground: each prop's base, plus the mound in front of each headstone.
    const keepOut = props.flatMap((p) => {
      const radius = (SHAPES[p.kind]?.radius ?? PUMPKIN_RADIUS) + CLEARANCE
      const circles = [{ x: p.x, z: p.z, radius: radius * p.scale }]
      if (p.kind === 'grave') {
        circles.push({
          x: p.x + Math.sin(p.rotation) * GRAVE_MOUND.offset * p.scale,
          z: p.z + Math.cos(p.rotation) * GRAVE_MOUND.offset * p.scale,
          radius: (GRAVE_MOUND.length / 2 + 0.1) * p.scale,
        })
      }
      return circles
    })
    const clear = (x: number, z: number, margin: number) =>
      keepOut.every((c) => (c.x - x) ** 2 + (c.z - z) ** 2 > (c.radius + margin) ** 2)

    /** Tries `count` spots, keeping those `make` accepts that are clear of the props. */
    const scatter = (
      count: number,
      margin: number,
      make: (x: number, z: number) => Omit<Placement, 'x' | 'z' | 'yaw'> | null,
      spot = anywhere,
    ) => {
      const placements: Placement[] = []
      for (let i = 0; i < count; i++) {
        const { x, z } = spot()
        const placement = make(x, z)
        if (placement && clear(x, z, margin)) placements.push({ x, z, yaw: rand() * Math.PI * 2, ...placement })
      }
      return placements
    }

    const grass = scatter(3200, 0.25, (x, z) => {
      const lush = grassiness(x, z)
      if (rand() > lush * 0.85 + 0.1) return null
      const size = (0.6 + rand() * 0.5) * (0.55 + lush * 0.5)
      const shade = 0.65 + rand() * 0.5
      return {
        scale: [size, size * (0.8 + rand() * 0.5), size],
        color: new Color(shade, shade, shade * (0.85 + rand() * 0.2)),
      }
    })

    const pebbles = scatter(260, 0.1, (x, z) => {
      if (rand() < grassiness(x, z)) return null
      const size = 0.04 + rand() ** 3 * 0.16
      const shade = 0.1 + rand() * 0.12
      return {
        y: size * 0.15,
        tilt: rand() * 0.6,
        scale: [size * (1 + rand() * 0.6), size * 0.55, size],
        color: new Color(shade, shade * 0.97, shade * 0.93),
      }
    })

    // Leaves drift around the dead trees, with a few blown further away.
    const trees = props.filter((p) => p.kind === 'tree')
    const nearTree = () => {
      if (!trees.length || rand() >= 0.75) return anywhere()
      const tree = trees[Math.floor(rand() * trees.length)]
      const angle = rand() * Math.PI * 2
      const reach = 0.4 + rand() ** 1.5 * 4.5
      return { x: tree.x + Math.sin(angle) * reach, z: tree.z + Math.cos(angle) * reach }
    }
    const leaves = scatter(
      420,
      0.05,
      () => {
        const size = 0.8 + rand() * 0.7
        return {
          y: 0.015 + rand() * 0.02,
          tilt: (rand() - 0.5) * 0.5,
          scale: [size, size, size],
          color: LEAF_COLORS[Math.floor(rand() * LEAF_COLORS.length)].clone().multiplyScalar(0.6 + rand() * 0.5),
        }
      },
      nearTree,
    )

    return [instanced(tuft, grassMat, grass), instanced(pebble, pebbleMat, pebbles), instanced(leaf, leafMat, leaves)]
  }, [cx, cz, props])

  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes])

  return meshes.map((mesh, i) => <primitive key={i} object={mesh} />)
}

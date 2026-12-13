import { memo, useMemo, type ComponentType } from 'react'
import { BoxGeometry, CylinderGeometry, DodecahedronGeometry, MeshStandardMaterial } from 'three'
import { CHUNK_SIZE, GRAVE_MOUND, generateChunk, mulberry32, type PropKind } from './layout'
import { GroundCover } from './GroundCover'
import { Pumpkin } from './Pumpkin'
import { Wisps } from './Wisps'

const barkMat = new MeshStandardMaterial({ color: '#2a2420', roughness: 1 })
const stoneMat = new MeshStandardMaterial({ color: '#5b6066', roughness: 0.95 })
const dirtMat = new MeshStandardMaterial({ color: '#241c16', roughness: 1 })
const rockMat = new MeshStandardMaterial({ color: '#3b3d40', roughness: 1, flatShading: true })

// Shared by every chunk, so streaming one in doesn't upload new geometry. The tree parts are one unit
// tall and stretched to length.
const trunkGeometry = new CylinderGeometry(0.1, 0.32, 1, 7)
const branchGeometry = new CylinderGeometry(0.025, 0.09, 1, 5)
const twigGeometry = new CylinderGeometry(0.012, 0.035, 1, 4)
const slabGeometry = new BoxGeometry(0.7, 0.84, 0.16)
const slabTopGeometry = new CylinderGeometry(0.35, 0.35, 0.16, 16)
const moundGeometry = new BoxGeometry(GRAVE_MOUND.width, 0.12, GRAVE_MOUND.length)
const crossPostGeometry = new BoxGeometry(0.14, 1.4, 0.14)
const crossBarGeometry = new BoxGeometry(0.7, 0.14, 0.14)
const rockGeometry = new DodecahedronGeometry(0.6, 0)

function DeadTree({ seed }: { seed: number }) {
  const { height, branches } = useMemo(() => {
    const rand = mulberry32(seed)
    const height = 4 + rand() * 3.5
    const branches = Array.from({ length: 3 + Math.floor(rand() * 4) }, () => ({
      y: height * (0.45 + rand() * 0.5),
      yaw: rand() * Math.PI * 2,
      tilt: 0.5 + rand() * 0.7,
      length: 1.2 + rand() * 1.6,
    }))
    return { height, branches }
  }, [seed])

  return (
    <group>
      <mesh geometry={trunkGeometry} material={barkMat} castShadow position-y={height / 2} scale-y={height} />
      {branches.map((b, i) => (
        <group key={i} position-y={b.y} rotation={[0, b.yaw, b.tilt]}>
          <mesh geometry={branchGeometry} material={barkMat} castShadow position-y={b.length / 2} scale-y={b.length} />
          <group position-y={b.length * 0.7} rotation-z={-0.8}>
            <mesh geometry={twigGeometry} material={barkMat} position-y={b.length * 0.2} scale-y={b.length * 0.4} />
          </group>
        </group>
      ))}
    </group>
  )
}

function Grave({ seed }: { seed: number }) {
  const tilt = (mulberry32(seed)() - 0.5) * 0.3
  return (
    <group>
      <group rotation-z={tilt}>
        <mesh geometry={slabGeometry} material={stoneMat} castShadow receiveShadow position-y={0.42} />
        <mesh geometry={slabTopGeometry} material={stoneMat} castShadow position-y={0.84} rotation-x={Math.PI / 2} />
      </group>
      <mesh geometry={moundGeometry} material={dirtMat} receiveShadow position={[0, 0.05, GRAVE_MOUND.offset]} />
    </group>
  )
}

function Cross({ seed }: { seed: number }) {
  const tilt = (mulberry32(seed)() - 0.5) * 0.4
  return (
    <group rotation-z={tilt}>
      <mesh geometry={crossPostGeometry} material={stoneMat} castShadow position-y={0.7} />
      <mesh geometry={crossBarGeometry} material={stoneMat} castShadow position-y={1.05} />
    </group>
  )
}

function Rock() {
  return (
    <mesh
      geometry={rockGeometry}
      material={rockMat}
      castShadow
      receiveShadow
      scale={[1, 0.6, 0.9]}
      position-y={0.15}
    />
  )
}

const components = {
  tree: DeadTree,
  grave: Grave,
  cross: Cross,
  rock: Rock,
  pumpkin: Pumpkin,
} satisfies Record<PropKind, ComponentType<{ seed: number }>>

export const Chunk = memo(function Chunk({ cx, cz }: { cx: number; cz: number }) {
  const props = useMemo(() => generateChunk(cx, cz), [cx, cz])
  return (
    <>
      {props.map((p, i) => {
        const Component = components[p.kind]
        return (
          <group key={i} position={[p.x, 0, p.z]} rotation-y={p.rotation} scale={p.scale}>
            <Component seed={p.seed} />
          </group>
        )
      })}
      <GroundCover cx={cx} cz={cz} props={props} />
      <Wisps x={cx * CHUNK_SIZE} z={cz * CHUNK_SIZE} />
    </>
  )
})

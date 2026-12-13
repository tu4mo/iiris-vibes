import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import {
  DoubleSide,
  MathUtils,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  Vector3,
  type Group,
} from 'three'
import { player } from './state'

const BAT_COUNT = 28

const bodyMat = new MeshStandardMaterial({ color: '#3a2f36', roughness: 0.8 })
const wingMat = new MeshStandardMaterial({ color: '#4a3644', roughness: 0.7, side: DoubleSide })
const eyeMat = new MeshBasicMaterial({ color: '#ff3020', toneMapped: false })

// Right wing outline in the wing's local plane: x points away from the body, y points forward.
const wingShape = new Shape()
wingShape.moveTo(0, 0.1)
wingShape.lineTo(0.3, 0.2)
wingShape.lineTo(0.62, 0.14)
wingShape.lineTo(0.85, -0.04)
wingShape.quadraticCurveTo(0.72, -0.02, 0.64, -0.16)
wingShape.quadraticCurveTo(0.54, -0.06, 0.42, -0.18)
wingShape.quadraticCurveTo(0.32, -0.06, 0.2, -0.17)
wingShape.quadraticCurveTo(0.12, -0.06, 0, -0.1)
wingShape.closePath()
const wingGeometry = new ShapeGeometry(wingShape)

type BatConfig = {
  radius: number
  height: number
  speed: number
  phase: number
  flapSpeed: number
  scale: number
}

const configs: BatConfig[] = Array.from({ length: BAT_COUNT }, () => ({
  // Orbits skip the band where the chase camera sits, so bats don't fly through the lens.
  radius: Math.random() < 0.4 ? MathUtils.randFloat(3, 4.5) : MathUtils.randFloat(12, 20),
  height: MathUtils.randFloat(2.5, 7),
  speed: MathUtils.randFloat(0.5, 1.2) * (Math.random() < 0.5 ? -1 : 1),
  phase: Math.random() * Math.PI * 2,
  flapSpeed: MathUtils.randFloat(14, 22),
  scale: MathUtils.randFloat(1.2, 1.9),
}))

const flockCenter = new Vector3()

function Bat() {
  return (
    <>
      <mesh material={bodyMat} scale={[0.09, 0.08, 0.17]}>
        <sphereGeometry args={[1, 10, 8]} />
      </mesh>
      <mesh material={bodyMat} position={[0, 0.03, 0.17]}>
        <sphereGeometry args={[0.065, 10, 8]} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh material={bodyMat} position={[side * 0.035, 0.1, 0.17]} rotation-z={-side * 0.3}>
            <coneGeometry args={[0.022, 0.08, 4]} />
          </mesh>
          <mesh material={eyeMat} position={[side * 0.028, 0.045, 0.225]}>
            <sphereGeometry args={[0.02, 6, 4]} />
          </mesh>
        </group>
      ))}
    </>
  )
}

export function Bats() {
  const bats = useRef<(Group | null)[]>([])
  const wings = useRef<(Group | null)[]>([])
  const scatter = useRef(0)

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    // The flock lazily trails the player, and flees outwards and upwards when the unicorn roars.
    flockCenter.lerp(player.position, 1 - Math.exp(-0.8 * Math.min(dt, 0.05)))
    scatter.current = MathUtils.damp(scatter.current, player.roar, player.roar > scatter.current ? 4 : 0.5, dt)
    const flee = scatter.current

    configs.forEach((c, i) => {
      const bat = bats.current[i]
      const wingPair = wings.current[i]
      if (!bat || !wingPair) return

      const speed = c.speed * (1 + flee * 2)
      const angle = c.phase + t * speed
      const radius = c.radius * (1 + flee * 1.2) + Math.sin(t * 0.7 + c.phase) * 0.8
      bat.position.set(
        flockCenter.x + Math.cos(angle) * radius,
        c.height + flee * 8 + Math.sin(t * 1.3 + c.phase) * 1.2,
        flockCenter.z + Math.sin(angle) * radius,
      )
      // Face along the orbit and bank into the turn.
      const dir = Math.sign(speed)
      bat.rotation.set(0, Math.atan2(-Math.sin(angle) * dir, Math.cos(angle) * dir), -dir * 0.35)

      const flap = Math.sin(t * c.flapSpeed * (1 + flee * 0.6) + c.phase)
      wingPair.children[0].rotation.z = flap * 0.9
      wingPair.children[1].rotation.z = -flap * 0.9
    })
  })

  return (
    <>
      {configs.map((c, i) => (
        <group
          key={i}
          ref={(el) => {
            bats.current[i] = el
          }}
          scale={c.scale}
        >
          <Bat />
          <group
            ref={(el) => {
              wings.current[i] = el
            }}
          >
            <group position-x={0.06}>
              <mesh material={wingMat} geometry={wingGeometry} rotation-x={Math.PI / 2} />
            </group>
            <group position-x={-0.06}>
              <mesh material={wingMat} geometry={wingGeometry} rotation-x={Math.PI / 2} scale-x={-1} />
            </group>
          </group>
        </group>
      ))}
    </>
  )
}

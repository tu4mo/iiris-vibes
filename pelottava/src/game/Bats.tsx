import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { MathUtils, Vector3, type Group } from 'three'
import { Bat } from './Bat'
import { player } from './state'

const BAT_COUNT = 28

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
  flapSpeed: MathUtils.randFloat(10, 16),
  scale: MathUtils.randFloat(0.9, 1.5),
}))

const flockCenter = new Vector3()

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
      // Beat up and down while sweeping back and forth, so the flapping reads from every side.
      wingPair.children.forEach((wing) => {
        const side = Math.sign(wing.position.x)
        wing.rotation.set(0, side * (0.25 + flap * 0.35), side * (0.1 + flap * 0.6))
      })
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
          <Bat
            wings={(el) => {
              wings.current[i] = el
            }}
          />
        </group>
      ))}
    </>
  )
}

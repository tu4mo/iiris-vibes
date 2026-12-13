import { Stars } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import type { DirectionalLight, Group } from 'three'
import { Chunk } from './Chunk'
import { Ground } from './Ground'
import { GrassWind } from './GroundCover'
import { chunkAt } from './layout'
import { player } from './state'

const VIEW_RADIUS = 2

export function World() {
  const [center, setCenter] = useState({ cx: 0, cz: 0 })
  const sky = useRef<Group>(null)
  const moonlight = useRef<DirectionalLight>(null)

  useFrame(() => {
    const { x, z } = player.position
    const { cx, cz } = chunkAt(x, z)
    if (cx !== center.cx || cz !== center.cz) setCenter({ cx, cz })

    // The sky and shadow-casting moonlight travel with the player so the world never ends.
    sky.current!.position.set(x, 0, z)
    const light = moonlight.current!
    light.position.set(x - 20, 30, z - 15)
    light.target.position.set(x, 0, z)
    light.target.updateMatrixWorld()
  })

  const chunks = []
  for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
    for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
      const cx = center.cx + dx
      const cz = center.cz + dz
      chunks.push(<Chunk key={`${cx},${cz}`} cx={cx} cz={cz} />)
    }
  }

  return (
    <>
      <color attach="background" args={['#06080e']} />
      <fog attach="fog" args={['#0a0e16', 8, 75]} />

      <ambientLight intensity={0.25} color="#6070a0" />
      <hemisphereLight args={['#34406a', '#0a0a0a', 0.5]} />
      <directionalLight
        ref={moonlight}
        color="#a9bcff"
        intensity={1.3}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-far={100}
        shadow-bias={-0.0005}
      />

      <group ref={sky}>
        <mesh position={[-70, 60, -90]}>
          <sphereGeometry args={[7, 32, 16]} />
          <meshBasicMaterial color="#e8f0ff" fog={false} toneMapped={false} />
        </mesh>
        <Stars radius={140} depth={40} count={4000} factor={5} fade speed={0.5} />
      </group>

      <Ground />
      <GrassWind />

      {chunks}
    </>
  )
}

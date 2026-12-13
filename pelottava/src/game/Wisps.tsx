import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  NoColorSpace,
  PointsMaterial,
  type Points,
} from 'three'
import { CHUNK_SIZE } from './layout'
import { canvasTexture } from './textures'

const COUNT = 18

const glow = canvasTexture(
  64,
  64,
  (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.6)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  },
  NoColorSpace,
)

// Additive blending so the transparent edges of each sprite never darken what is behind them.
const material = new PointsMaterial({
  color: '#7dffb5',
  size: 0.35,
  map: glow,
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  toneMapped: false,
})

/** Ghostly will-o'-the-wisps drifting over the chunk centred on (x, z). */
export function Wisps({ x, z }: { x: number; z: number }) {
  const wisps = useMemo(() => {
    // Deterministic per chunk, so a chunk's wisps look the same each time it streams back in.
    let n = 0
    const rand = () => {
      const v = Math.sin(++n * 12.9898 + x * 78.233 + z * 37.719) * 43758.5453
      return v - Math.floor(v)
    }
    return Array.from({ length: COUNT }, () => ({
      x: x + (rand() - 0.5) * CHUNK_SIZE,
      y: 0.4 + rand() * 2.6,
      z: z + (rand() - 0.5) * CHUNK_SIZE,
      phase: rand() * Math.PI * 2,
      speed: 0.2 + rand() * 0.4,
    }))
  }, [x, z])

  const geometry = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(COUNT * 3), 3))
    return g
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const points = useRef<Points>(null)

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const position = points.current!.geometry.attributes.position
    wisps.forEach((w, i) => {
      const a = t * w.speed + w.phase
      position.setXYZ(i, w.x + Math.sin(a) * 0.8, w.y + Math.sin(a * 1.7) * 0.4, w.z + Math.cos(a * 0.8) * 0.8)
    })
    position.needsUpdate = true
  })

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} />
}

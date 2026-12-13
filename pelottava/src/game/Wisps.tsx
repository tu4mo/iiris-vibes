import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  PointsMaterial,
  type Points,
} from 'three'

function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.6)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

// Additive blending so the transparent edges of each sprite never darken what is behind them.
const material = new PointsMaterial({
  color: '#7dffb5',
  size: 0.35,
  map: glowTexture(),
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  toneMapped: false,
})

/** Ghostly will-o'-the-wisps drifting over one chunk of the world. */
export function Wisps({ x, z, size, count = 18 }: { x: number; z: number; size: number; count?: number }) {
  const wisps = useMemo(() => {
    // Deterministic per chunk, so a chunk's wisps look the same each time it streams back in.
    let n = 0
    const rand = () => {
      const v = Math.sin(++n * 12.9898 + x * 78.233 + z * 37.719) * 43758.5453
      return v - Math.floor(v)
    }
    return Array.from({ length: count }, () => ({
      x: x + (rand() - 0.5) * size,
      y: 0.4 + rand() * 2.6,
      z: z + (rand() - 0.5) * size,
      phase: rand() * Math.PI * 2,
      speed: 0.2 + rand() * 0.4,
    }))
  }, [x, z, size, count])

  const geometry = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3))
    return g
  }, [count])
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

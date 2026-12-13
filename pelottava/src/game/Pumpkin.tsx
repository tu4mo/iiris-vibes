import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace, type Group } from 'three'
import { eatenPumpkins } from './state'

// The textures wrap a sphere, so 512px spans the full circumference and 256px pole to pole.
// The face is drawn around u = 0.25, which three.js maps to the sphere's +Z side.
const WIDTH = 512
const HEIGHT = 256
const FACE_X = WIDTH / 4
const FACE_Y = HEIGHT / 2

type Draw = (ctx: CanvasRenderingContext2D) => void

const polygon = (ctx: CanvasRenderingContext2D, points: [number, number][]) => {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(FACE_X + x, FACE_Y + y) : ctx.lineTo(FACE_X + x, FACE_Y + y)))
  ctx.closePath()
  ctx.fill()
}

const faces: Draw[] = [
  // Classic: triangle eyes, triangle nose and a gap-toothed grin.
  (ctx) => {
    polygon(ctx, [[-38, -8], [-14, -8], [-26, -32]])
    polygon(ctx, [[14, -8], [38, -8], [26, -32]])
    polygon(ctx, [[-6, 4], [6, 4], [0, -6]])
    polygon(ctx, [
      [-48, 12], [-30, 18], [-24, 28], [-16, 19], [6, 19], [12, 28], [18, 19], [48, 12],
      [36, 34], [16, 44], [-16, 44], [-36, 34],
    ])
  },
  // Angry: slanted eyes and a zig-zag mouth.
  (ctx) => {
    polygon(ctx, [[-40, -24], [-12, -10], [-36, -6]])
    polygon(ctx, [[40, -24], [12, -10], [36, -6]])
    polygon(ctx, [
      [-46, 14], [-34, 22], [-24, 12], [-12, 22], [0, 12], [12, 22], [24, 12], [34, 22], [46, 14],
      [40, 30], [30, 40], [20, 30], [10, 42], [0, 32], [-10, 42], [-20, 30], [-30, 40], [-40, 30],
    ])
  },
  // Screaming: hollow round eyes and a long open mouth.
  (ctx) => {
    ctx.beginPath()
    ctx.ellipse(FACE_X - 24, FACE_Y - 16, 11, 14, 0, 0, Math.PI * 2)
    ctx.ellipse(FACE_X + 24, FACE_Y - 16, 11, 14, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(FACE_X, FACE_Y + 26, 15, 22, 0, 0, Math.PI * 2)
    ctx.fill()
  },
]

function canvasTexture(paint: Draw) {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  paint(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const materials = faces.map(
  (drawFace) =>
    new MeshStandardMaterial({
      roughness: 0.7,
      // Orange skin with darker ribs, and the carved face left dark.
      map: canvasTexture((ctx) => {
        ctx.fillStyle = '#d4610f'
        ctx.fillRect(0, 0, WIDTH, HEIGHT)
        ctx.strokeStyle = '#8a3606'
        ctx.lineWidth = 6
        for (let x = 0; x < WIDTH; x += WIDTH / 12) {
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.lineTo(x, HEIGHT)
          ctx.stroke()
        }
        ctx.fillStyle = '#1a0600'
        drawFace(ctx)
      }),
      // Candlelight shining out through the face.
      emissive: '#ffa53a',
      emissiveIntensity: 3,
      emissiveMap: canvasTexture((ctx) => {
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, WIDTH, HEIGHT)
        ctx.fillStyle = '#ffffff'
        drawFace(ctx)
      }),
    }),
)

const stemMat = new MeshStandardMaterial({ color: '#3b4a1f', roughness: 1 })

export function Pumpkin({ seed }: { seed: number }) {
  const ref = useRef<Group>(null)

  useFrame(({ clock }) => {
    const eaten = eatenPumpkins.get(seed) ?? 0
    const group = ref.current!
    group.visible = eaten < 1
    if (eaten === 0 || eaten === 1) return
    // Shrinks bite by bite, squashing with each chomp.
    const chomp = Math.abs(Math.sin(clock.elapsedTime * 9)) * 0.12
    const size = 1 - eaten * 0.6
    group.scale.set(size * (1 + chomp), size * (1 - chomp), size * (1 + chomp))
  })

  return (
    <group ref={ref}>
      <mesh material={materials[seed % materials.length]} castShadow scale={[1, 0.8, 1]} position-y={0.3}>
        <sphereGeometry args={[0.38, 32, 16]} />
      </mesh>
      <mesh material={stemMat} position-y={0.64}>
        <cylinderGeometry args={[0.03, 0.05, 0.16, 5]} />
      </mesh>
    </group>
  )
}

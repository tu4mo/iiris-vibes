import { CanvasTexture, SRGBColorSpace } from 'three'

/**
 * A texture painted on a 2D canvas. When it wraps a sphere, its width spans the full circumference and
 * its height runs pole to pole; u = 0.25 is the sphere's +Z side, so that's where faces are drawn.
 */
export function canvasTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
  colorSpace: string = SRGBColorSpace,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = colorSpace
  return texture
}

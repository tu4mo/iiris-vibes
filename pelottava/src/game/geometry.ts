import {
  BufferGeometry,
  CatmullRomCurve3,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  TubeGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type Vec3 = [number, number, number]

// Helpers for building organic shapes procedurally. Every geometry they return is indexed and
// carries position, normal and uv attributes, so they can all be merged into a single draw call.

/** A geometry from raw vertex data, with smooth normals. */
export function indexedGeometry(positions: number[], uvs: number[], indices: number[]) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

type Section = { z: number; y: number; w: number; h: number }

/** Sweeps (super)elliptical cross-sections along +Z. Useful for skulls and other blobby bones. */
export function loft(sections: Section[], radial: number, squareness: number) {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const e = 2 / squareness
  sections.forEach((s, i) => {
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2
      const cos = Math.cos(a)
      const sin = Math.sin(a)
      positions.push(
        s.w * Math.sign(cos) * Math.abs(cos) ** e,
        s.y + s.h * Math.sign(sin) * Math.abs(sin) ** e,
        s.z,
      )
      uvs.push(j / radial, i / (sections.length - 1))
    }
  })
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j
      const b = a + radial + 1
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  return indexedGeometry(positions, uvs, indices)
}

/** A tube through `points` whose thickness follows `taper(t)` from start (t = 0) to end (t = 1). */
export function taperedTube(
  points: Vec3[],
  radius: number,
  taper: (t: number) => number,
  tubular: number,
  radial: number,
) {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
  const geometry = new TubeGeometry(curve, tubular, radius, radial, false)
  const position = geometry.attributes.position
  const center = new Vector3()
  const v = new Vector3()
  for (let i = 0; i <= tubular; i++) {
    curve.getPointAt(i / tubular, center)
    const k = taper(i / tubular)
    for (let j = 0; j <= radial; j++) {
      const index = i * (radial + 1) + j
      v.fromBufferAttribute(position, index).sub(center).multiplyScalar(k).add(center)
      position.setXYZ(index, v.x, v.y, v.z)
    }
  }
  geometry.computeVertexNormals()
  return geometry
}

export function place(
  geometry: BufferGeometry,
  position: Vec3 = [0, 0, 0],
  rotation: Vec3 = [0, 0, 0],
  scale: Vec3 = [1, 1, 1],
) {
  return geometry.applyMatrix4(
    new Matrix4().compose(
      new Vector3(...position),
      new Quaternion().setFromEuler(new Euler(...rotation)),
      new Vector3(...scale),
    ),
  )
}

export function merge(geometries: BufferGeometry[]) {
  const merged = mergeGeometries(geometries)
  geometries.forEach((g) => g.dispose())
  return merged
}

import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Color, MeshStandardMaterial, type Mesh } from 'three'
import { player } from './state'
import { DETAIL_SCALE, GRASS_MASK_GLSL, PATCH_SCALE, groundNoise } from './terrain'

// The ground mesh follows the player around, so everything is painted from world-space noise:
// patches of turf and bare earth, wet mud that catches the moonlight, and grainy bump detail.
const material = new MeshStandardMaterial()
material.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, {
    uGroundNoise: { value: groundNoise },
    uDirt: { value: new Color('#2b2119') },
    uDirtLight: { value: new Color('#40311f') },
    uTurf: { value: new Color('#18231a') },
    uTurfDry: { value: new Color('#3a3a25') },
    uMud: { value: new Color('#120f0d') },
    uBump: { value: 3 },
  })
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec2 vGroundXZ;
      uniform sampler2D uGroundNoise;
      uniform vec3 uDirt;
      uniform vec3 uDirtLight;
      uniform vec3 uTurf;
      uniform vec3 uTurfDry;
      uniform vec3 uMud;
      uniform float uBump;
      ${GRASS_MASK_GLSL}

      // Tilts the normal by a height field's screen-space slope (as three's bump mapping does).
      vec3 groundPerturb(vec3 surfPos, vec3 surfNormal, vec2 dHdxy, float faceDir) {
        vec3 sigmaX = normalize(dFdx(surfPos));
        vec3 sigmaY = normalize(dFdy(surfPos));
        vec3 r1 = cross(sigmaY, surfNormal);
        vec3 r2 = cross(surfNormal, sigmaX);
        float det = dot(sigmaX, r1) * faceDir;
        vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
        return normalize(abs(det) * surfNormal - grad);
      }`,
    )
    .replace(
      '#include <map_fragment>',
      `float patchN = texture2D(uGroundNoise, vGroundXZ / ${PATCH_SCALE.toFixed(1)}).r;
      float detailN = texture2D(uGroundNoise, vGroundXZ / ${DETAIL_SCALE.toFixed(1)}).g;
      float fineN = texture2D(uGroundNoise, vGroundXZ / 2.3).r;
      float grainN = texture2D(uGroundNoise, vGroundXZ / 0.6).g;
      float grass = grassMask(patchN, detailN);
      float mud = 1.0 - smoothstep(0.16, 0.27, patchN + (detailN - 0.5) * 0.2);
      vec3 groundColor = mix(
        mix(uDirt, uDirtLight, fineN),
        mix(uTurf, uTurfDry, detailN * 0.6 + fineN * 0.4),
        grass
      );
      groundColor = mix(groundColor, uMud, mud * 0.85);
      groundColor *= mix(0.55 + grainN * 0.9, 1.0, mud);
      diffuseColor.rgb *= groundColor;
      float groundHeight = (fineN * 0.45 + grainN * 0.55) * (1.0 - mud * 0.85);`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.28, mud);`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      normal = groundPerturb(-vViewPosition, normal, vec2(dFdx(groundHeight), dFdy(groundHeight)) * uBump, faceDirection);`,
    )
}

export function Ground() {
  const ref = useRef<Mesh>(null)
  // Travel with the player so the ground never ends.
  useFrame(() => ref.current!.position.set(player.position.x, 0, player.position.z))
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} receiveShadow material={material}>
      <planeGeometry args={[400, 400]} />
    </mesh>
  )
}

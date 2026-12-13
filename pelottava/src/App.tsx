import { KeyboardControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import { Bats } from './game/Bats'
import { keyMap } from './game/controls'
import { Player } from './game/Player'
import { World } from './game/World'

export default function App() {
  return (
    <KeyboardControls map={keyMap}>
      {/* The effect composer does its own antialiasing, so the canvas doesn't need to. */}
      <Canvas shadows gl={{ antialias: false }} camera={{ fov: 60, near: 0.1, far: 400, position: [0, 3.4, -7.5] }}>
        <World />
        <Player />
        <Bats />
        <EffectComposer>
          <Bloom intensity={1.2} luminanceThreshold={0.6} mipmapBlur />
          <Vignette offset={0.25} darkness={0.85} />
        </EffectComposer>
      </Canvas>
      <div className="hud">
        <h1>Pelottava</h1>
        <ul>
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</li>
          <li><kbd>Shift</kbd> gallop</li>
          <li><kbd>Space</kbd> jump</li>
          <li><kbd>E</kbd> roar</li>
          <li>drag to look around</li>
        </ul>
      </div>
    </KeyboardControls>
  )
}

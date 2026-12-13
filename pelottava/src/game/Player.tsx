import { useKeyboardControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { MathUtils, Vector3, type Group } from 'three'
import type { Controls } from './controls'
import { findNearest, isBlocked, resolveCollisions } from './collision'
import { SkeletonUnicorn, type Motion } from './SkeletonUnicorn'
import { eatenPumpkins, player } from './state'

const WALK_SPEED = 6
const RUN_SPEED = 15
const TURN_SPEED = 2.4
const JUMP_VELOCITY = 8
const GRAVITY = 22
const CAMERA_DISTANCE = 8.2
const CAMERA_ELEVATION = 0.43
// The body is long, so it collides as three circles from chest to rump: [offset forward, radius].
const HITBOX = [
  [0.9, 0.4],
  [0.2, 0.5],
  [-0.6, 0.4],
] as const
// Eating a pumpkin: how close the mouth must get to notice it, and how long it takes.
const SNIFF_RANGE = 1.3
// With the neck fully lowered, the mouth sits roughly this far in front of the unicorn's origin.
const GRAZE_REACH = 1.6
const MEAL_TIME = 2.8
const CHEW_START = 0.55
const CHEW_END = MEAL_TIME - 0.7
// Camera angles to watch a meal or a roar from, relative to behind the unicorn: side-on first, then from the
// front or back quarter.
const SIDE_VIEWS = [Math.PI / 2, Math.PI / 2 - 0.5, Math.PI / 2 + 0.6]
const SIDE_VIEW_DISTANCE = 6

const cameraGoal = new Vector3()
const lookGoal = new Vector3()
const look = new Vector3(0, 1.8, 2)

/** Wraps an angle to -PI..PI. */
const wrapAngle = (angle: number) => MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI

export function Player() {
  const ref = useRef<Group>(null)
  const motion = useRef<Motion>({ speed: 0, airborne: false, roar: 0, graze: 0, chew: 0, dip: 0 })
  const meal = useRef<{ seed: number; x: number; z: number; time: number } | null>(null)
  const verticalVelocity = useRef(0)
  const [, getKeys] = useKeyboardControls<Controls>()
  const orbit = useRef({ yaw: 0, pitch: 0, dragging: false })
  // While eating or roaring, the camera swings round to watch from the side: 0 behind, 1 fully side-on.
  const sideView = useRef({ amount: 0, yaw: Math.PI / 2 })
  const wasRoaring = useRef(false)
  const canvas = useThree((state) => state.gl.domElement)

  // Drag with the mouse to look around the unicorn.
  useEffect(() => {
    const o = orbit.current
    const down = (e: PointerEvent) => {
      o.dragging = true
      canvas.setPointerCapture(e.pointerId)
    }
    const up = () => {
      o.dragging = false
    }
    const move = (e: PointerEvent) => {
      if (!o.dragging) return
      o.yaw -= e.movementX * 0.006
      o.pitch = MathUtils.clamp(o.pitch + e.movementY * 0.004, -0.38, 0.9)
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('pointermove', move)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointermove', move)
    }
  }, [canvas])

  /** Picks the side to watch the head at (x, z) from, skipping any view a tree trunk would block. */
  const chooseSideView = (heading: number, x: number, z: number) => {
    const side = sideView.current
    // Stay on the side the camera is already on, or else the one it leans towards.
    const preferred = (side.amount > 0.1 ? side.yaw : orbit.current.yaw) < 0 ? -1 : 1
    const views = SIDE_VIEWS.flatMap((yaw) => [preferred * yaw, -preferred * yaw])
    const clear = views.find((yaw) => {
      const angle = heading + Math.PI + yaw
      const cameraX = x + Math.sin(angle) * SIDE_VIEW_DISTANCE
      const cameraZ = z + Math.cos(angle) * SIDE_VIEW_DISTANCE
      return !isBlocked(x, z, cameraX, cameraZ, 0.8, 0.9)
    })
    side.yaw = clear ?? views[0]
  }

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const keys = getKeys()
    const m = motion.current
    const pos = player.position

    const eating = meal.current !== null
    const throttle = eating ? 0 : Number(keys.forward) - Number(keys.back)
    const steer = eating ? 0 : Number(keys.left) - Number(keys.right)
    const topSpeed = keys.run ? RUN_SPEED : WALK_SPEED
    const targetSpeed = throttle * topSpeed * (throttle < 0 ? 0.5 : 1)

    m.speed = MathUtils.damp(m.speed, targetSpeed, m.airborne ? 1 : 4, dt)
    m.roar = MathUtils.damp(m.roar, keys.roar && !eating ? 1 : 0, 6, dt)
    player.roar = m.roar
    player.heading += steer * TURN_SPEED * dt

    const forwardX = Math.sin(player.heading)
    const forwardZ = Math.cos(player.heading)
    const startX = pos.x
    const startZ = pos.z
    pos.x += forwardX * m.speed * dt
    pos.z += forwardZ * m.speed * dt
    for (const [offset, radius] of HITBOX) {
      const cx = pos.x + forwardX * offset
      const cz = pos.z + forwardZ * offset
      const resolved = resolveCollisions(cx, cz, radius, pos.y)
      pos.x += resolved.x - cx
      pos.z += resolved.z - cz
    }
    // When blocked, slow down to the speed actually made, so the legs don't gallop on the spot.
    if (dt > 0) {
      const madeSpeed = ((pos.x - startX) * forwardX + (pos.z - startZ) * forwardZ) / dt
      m.speed = m.speed > 0 ? MathUtils.clamp(madeSpeed, 0, m.speed) : MathUtils.clamp(madeSpeed, m.speed, 0)
    }

    // Sniff out an uneaten pumpkin just ahead of the mouth, then lean down and eat it.
    if (!meal.current && !m.airborne && m.roar < 0.2) {
      const pumpkin = findNearest(
        pos.x + forwardX * GRAZE_REACH,
        pos.z + forwardZ * GRAZE_REACH,
        'pumpkin',
        SNIFF_RANGE,
        (p) => !eatenPumpkins.has(p.seed),
      )
      if (pumpkin) {
        meal.current = { seed: pumpkin.seed, x: pumpkin.x, z: pumpkin.z, time: 0 }
        // Pick the camera angle from where the unicorn will stand while eating.
        const heading = Math.atan2(pumpkin.x - pos.x, pumpkin.z - pos.z)
        chooseSideView(
          heading,
          pumpkin.x - Math.sin(heading) * GRAZE_REACH * 0.3,
          pumpkin.z - Math.cos(heading) * GRAZE_REACH * 0.3,
        )
        eatenPumpkins.set(pumpkin.seed, 0)
      }
    }
    const roaring = keys.roar && !meal.current
    if (roaring && !wasRoaring.current) chooseSideView(player.heading, pos.x + forwardX, pos.z + forwardZ)
    wasRoaring.current = roaring

    const food = meal.current
    if (food) {
      food.time += dt
      // Turn to face the pumpkin and shuffle into reach of it: first to roughly where the lowered
      // mouth will be, then, as the head comes down, until the mouth is right over the pumpkin.
      const dx = food.x - pos.x
      const dz = food.z - pos.z
      const turn = wrapAngle(Math.atan2(dx, dz) - player.heading)
      player.heading = MathUtils.damp(player.heading, player.heading + turn, 6, dt)
      const distance = Math.hypot(dx, dz) || 1
      const pull = 1 - Math.exp(-5 * dt)
      const aim = m.graze ** 4
      pos.x += MathUtils.lerp(dx * (1 - GRAZE_REACH / distance), food.x - player.mouth.x, aim) * pull
      pos.z += MathUtils.lerp(dz * (1 - GRAZE_REACH / distance), food.z - player.mouth.z, aim) * pull

      m.graze = MathUtils.damp(m.graze, food.time < CHEW_END + 0.2 ? 1 : 0, 6, dt)
      const chewing = food.time > CHEW_START && food.time < CHEW_END
      m.chew = chewing ? Math.abs(Math.sin((food.time - CHEW_START) * 9)) : MathUtils.damp(m.chew, 0, 10, dt)
      const eaten = MathUtils.clamp((food.time - CHEW_START) / (CHEW_END - CHEW_START), 0, 1)
      eatenPumpkins.set(food.seed, eaten)
      m.dip = MathUtils.damp(m.dip, food.time < CHEW_END ? eaten : 0, 6, dt)
      if (food.time >= MEAL_TIME) meal.current = null
    } else {
      m.graze = MathUtils.damp(m.graze, 0, 6, dt)
      m.chew = MathUtils.damp(m.chew, 0, 10, dt)
      m.dip = MathUtils.damp(m.dip, 0, 6, dt)
    }

    if (keys.jump && !m.airborne && !eating) {
      verticalVelocity.current = JUMP_VELOCITY
      m.airborne = true
    }
    if (m.airborne) {
      verticalVelocity.current -= GRAVITY * dt
      pos.y += verticalVelocity.current * dt
      if (pos.y <= 0) {
        pos.y = 0
        verticalVelocity.current = 0
        m.airborne = false
      }
    }

    ref.current!.position.copy(pos)
    ref.current!.rotation.y = player.heading

    // Third-person chase camera that pulls back as the unicorn speeds up. A mouse-drag orbit
    // offset swings back behind the unicorn once it starts moving again.
    const o = orbit.current
    if (!o.dragging && Math.abs(m.speed) > 0.5) {
      o.yaw = MathUtils.damp(wrapAngle(o.yaw), 0, 2, dt)
      o.pitch = MathUtils.damp(o.pitch, 0, 2, dt)
    }
    const side = sideView.current
    side.amount = MathUtils.damp(side.amount, (meal.current || roaring) && !o.dragging ? 1 : 0, 2.5, dt)
    const s = side.amount
    const distance = MathUtils.lerp(CAMERA_DISTANCE + Math.abs(m.speed) * 0.15, SIDE_VIEW_DISTANCE, s)
    const angle = player.heading + Math.PI + MathUtils.lerp(o.yaw, side.yaw, s)
    const elevation = MathUtils.lerp(CAMERA_ELEVATION + o.pitch, 0.2, s)
    cameraGoal.set(
      pos.x + Math.sin(angle) * Math.cos(elevation) * distance,
      pos.y + Math.sin(elevation) * distance,
      pos.z + Math.cos(angle) * Math.cos(elevation) * distance,
    )
    // Side-on, keep up with a moving unicorn more tightly, or the camera would trail behind it.
    const follow = o.dragging ? 10 : 3 + 6 * s * Math.min(Math.abs(m.speed) / RUN_SPEED, 1)
    camera.position.lerp(cameraGoal, 1 - Math.exp(-follow * dt))
    if (m.roar > 0.05) {
      camera.position.x += (Math.random() - 0.5) * 0.08 * m.roar
      camera.position.y += (Math.random() - 0.5) * 0.08 * m.roar
    }

    // Side-on, look at the head (lowered to the pumpkin while eating) rather than ahead of the unicorn.
    const lead = MathUtils.lerp(Math.max(0, Math.cos(o.yaw)) * 2, 0.9, s)
    lookGoal.set(pos.x + forwardX * lead, pos.y + MathUtils.lerp(1.8, 1.1, s * m.graze), pos.z + forwardZ * lead)
    look.lerp(lookGoal, 1 - Math.exp(-10 * dt))
    camera.lookAt(look)
  })

  return (
    <group ref={ref}>
      <SkeletonUnicorn motion={motion} />
    </group>
  )
}

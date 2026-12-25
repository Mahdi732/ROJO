import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useRef, useState } from 'react'
import type { Group } from 'three'
import { FLAVORS } from '../../config/flavors'
import { countCans, type Cart } from '../../store/cart'
import { BasketPhysics } from './basketPhysics'
import { Handles } from './handles'
import { useCanSwarm } from './useCanSwarm'
import { BASKET, usePackaging } from './usePackaging'

/** Cans simulated at most; the cart itself keeps counting. */
const MAX_CANS = 26
const OFFSTAGE = -1.9
/** Camera distance at which a drag of the full stage height counts as 1. */
const DRAG_DISTANCE = 1.73

/** Drops or lifts out cans until the basket shows the cart, or as much of it as fits. */
function match(physics: BasketPhysics, cart: Cart) {
  const wanted = FLAVORS.map(({ id }) => cart[id] ?? 0)
  const shown = FLAVORS.map((_, index) => physics.count(index))
  const move = (index: number, by: 1 | -1) => {
    shown[index] += by
    if (by > 0) physics.drop(index)
    else physics.take(index)
  }
  wanted.forEach((count, index) => {
    while (shown[index] > count) move(index, -1)
  })
  const room = Math.min(countCans(cart), MAX_CANS)
  // At the cap, a flavor with no can to show takes the place of the most common one.
  wanted.forEach((count, index) => {
    if (count > 0 && shown[index] === 0 && shown.reduce((a, b) => a + b, 0) >= room) {
      move(shown.indexOf(Math.max(...shown)), -1)
      move(index, 1)
    }
  })
  while (shown.reduce((a, b) => a + b, 0) < room) {
    const missing = wanted.map((count, index) => count - shown[index])
    move(missing.indexOf(Math.max(...missing)), 1)
  }
}

const setCursor = ({ nativeEvent }: ThreeEvent<PointerEvent>, cursor: string) => {
  if (nativeEvent.target instanceof HTMLElement) nativeEvent.target.style.cursor = cursor
}

interface Props {
  cart: Cart
  /** False during Checkout: the basket waits off stage. */
  active: boolean
  still: boolean
  onOverflow: (overflowing: boolean) => void
}

export function Basket({ cart, active, still, onOverflow }: Props) {
  const { model } = usePackaging(BASKET, 2)
  const swarm = useCanSwarm()
  const [physics] = useState(() => new BasketPhysics())
  const root = useRef<Group>(null)
  const shell = useRef<Group>(null)
  const handles = useRef<Handles | null>(null)
  const grip = useRef({ id: -1, x: 0, y: 0, time: 0 })
  /** Frames left to draw after the last change, so nothing stops one frame short. */
  const fresh = useRef(0)
  const height = useThree((state) => state.size.height)
  const overflowing = useRef(false)
  const crowded = countCans(cart) > MAX_CANS

  useEffect(() => {
    fresh.current = 3
    if (!active) {
      physics.basket.release()
      return
    }
    match(physics, cart)
    if (still) physics.settle()
  }, [physics, swarm, cart, active, still])

  const grab = (event: ThreeEvent<PointerEvent>) => {
    if (!active || event.button !== 0 || physics.basket.held) return
    event.stopPropagation()
    ;(event.target as Element).setPointerCapture(event.pointerId)
    grip.current = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
    physics.basket.grab()
    setCursor(event, 'grabbing')
  }

  const drag = (event: ThreeEvent<PointerEvent>) => {
    const last = grip.current
    if (!physics.basket.held || event.pointerId !== last.id) return
    const seconds = (event.timeStamp - last.time) / 1000
    // The basket keeps up with the finger however small it is drawn.
    const reach = (height * DRAG_DISTANCE) / event.camera.position.length()
    physics.basket.drag((event.clientX - last.x) / reach, (event.clientY - last.y) / reach, seconds)
    last.x = event.clientX
    last.y = event.clientY
    last.time = event.timeStamp
  }

  const release = (event: ThreeEvent<PointerEvent>) => {
    if (event.pointerId !== grip.current.id) return
    grip.current.id = -1
    physics.basket.release()
    setCursor(event, 'grab')
  }

  useFrame(({ gl }, rawDelta) => {
    if (!root.current || !shell.current) return
    const delta = Math.min(rawDelta, 0.04)
    const from = root.current.position.x
    easing.damp(root.current.position, 'x', active ? 0 : OFFSTAGE, still ? 0.001 : active ? 0.28 : 0.34, delta)
    root.current.visible = root.current.position.x > OFFSTAGE + 0.1
    if (!root.current.visible) return

    handles.current ??= new Handles(shell.current)
    const rattling = handles.current.advance(physics.basket.acceleration.length(), delta)
    if (physics.busy || rattling || Math.abs(root.current.position.x - from) > 1e-5) fresh.current = 3
    // At rest the pile, its shadows and the instance buffers can all be left alone.
    if (fresh.current === 0) return
    fresh.current--
    gl.shadowMap.needsUpdate = true

    if (active) physics.advance(delta)
    shell.current.position.copy(physics.basket.position)
    shell.current.quaternion.copy(physics.basket.rotation)
    swarm.begin()
    for (const { flavor, position, rotation, fade } of physics.bodies) swarm.put(flavor, position, rotation, fade)
    swarm.commit()

    const now = crowded || physics.spilled > 0
    if (now !== overflowing.current) {
      overflowing.current = now
      onOverflow(now)
    }
  })

  return (
    <group ref={root}>
      <group ref={shell}>
        <primitive object={model} />
        {/* A generous, invisible grip: pierced walls and thin handles are hard to hit. */}
        <mesh
          visible={false}
          position-y={0.12}
          onPointerDown={grab}
          onPointerMove={drag}
          onPointerUp={release}
          onLostPointerCapture={release}
          onPointerOver={(event) => active && !physics.basket.held && setCursor(event, 'grab')}
          onPointerOut={(event) => !physics.basket.held && setCursor(event, '')}
        >
          <boxGeometry args={[0.48, 0.28, 0.35]} />
        </mesh>
      </group>
      <primitive object={swarm.group} />
    </group>
  )
}

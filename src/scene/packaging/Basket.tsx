import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useRef, useState } from 'react'
import type { Group } from 'three'
import { FLAVORS } from '../../config/flavors'
import { countCans, type Cart } from '../../store/cart'
import { BasketPhysics } from './basketPhysics'
import { useCanSwarm } from './useCanSwarm'
import { BASKET, usePackaging } from './usePackaging'

/** Cans simulated at most; the cart itself keeps counting. */
const MAX_CANS = 26
const YAW = 0.36
const OFFSTAGE = -1.9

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
  const overflowing = useRef(false)
  const crowded = countCans(cart) > MAX_CANS

  useEffect(() => {
    if (!active) return
    match(physics, cart)
    if (still) physics.settle()
  }, [physics, cart, active, still])

  useFrame((_, rawDelta) => {
    if (!root.current) return
    const delta = Math.min(rawDelta, 0.04)
    easing.damp(root.current.position, 'x', active ? 0 : OFFSTAGE, still ? 0.001 : active ? 0.28 : 0.34, delta)
    root.current.visible = root.current.position.x > OFFSTAGE + 0.1
    if (!root.current.visible) return

    if (active) physics.advance(delta)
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
    <group ref={root} rotation-y={YAW}>
      <primitive object={model} />
      <primitive object={swarm.group} />
    </group>
  )
}

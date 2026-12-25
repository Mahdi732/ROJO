import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AnimationMixer, LoopOnce, MathUtils, Quaternion, Vector3, type AnimationClip, type Object3D } from 'three'
import { FLAVORS } from '../../config/flavors'
import type { Cart } from '../../store/cart'
import { Mist, type MistHandle } from './Mist'
import { departureTime, FLIGHT, isPresent, placeBox, placeCan, planPacking } from './packing'
import { useCanSwarm } from './useCanSwarm'
import { BOX, usePackaging } from './usePackaging'

/** Plays the lid to `seconds` after it started closing, with a soft start and landing. Pauses itself on the last frame, lid down. */
function closeLid(mixer: AnimationMixer, clip: AnimationClip, seconds: number, duration: number) {
  const close = mixer.clipAction(clip)
  if (close.paused) return
  close.setLoop(LoopOnce, 1)
  close.clampWhenFinished = true
  close.timeScale = clip.duration / duration
  close.play()
  const share = MathUtils.clamp(seconds / duration, 0, 1)
  mixer.setTime(MathUtils.lerp(share, MathUtils.smoothstep(share, 0, 1), 0.65) * duration)
}

const position = new Vector3()
const canPosition = new Vector3()
const canRotation = new Quaternion()

interface Props {
  order: Cart
  narrow: boolean
  shipping: boolean
  still: boolean
  onProgress: (share: number) => void
  onPacked: () => void
  onShipped: () => void
}

/** Boxes glide in, fill up can by can, close, and leave when the order is placed. */
export function PackingLine({ order, narrow, shipping, still, onProgress, onPacked, onShipped }: Props) {
  const { model, animations } = usePackaging(BOX, 0.7, 0.3)
  const swarm = useCanSwarm()
  const mist = useRef<MistHandle>(null)
  const plan = useMemo(() => planPacking(FLAVORS.map(({ id }) => order[id] ?? 0), narrow), [order, narrow])
  const clock = useRef({ time: 0, leaving: 0, seated: -1, packed: false, shipped: false })

  const clip = animations.find(({ name }) => name === 'Box_Close')
  if (!clip) throw new Error('ROJO_Delivery_Box.glb has no Box_Close clip')

  const boxes = useMemo(
    () =>
      plan.boxes.map(() => {
        const object: Object3D = model.clone(true)
        object.visible = false
        return { object, tray: object.getObjectByName('Box_Tray'), mixer: new AnimationMixer(object) }
      }),
    [plan, model],
  )

  useEffect(
    () => () => {
      for (const { object, mixer } of boxes) {
        mixer.stopAllAction()
        mixer.uncacheRoot(object)
      }
    },
    [boxes],
  )

  useFrame(({ gl }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    const state = clock.current
    const before = state.time
    state.time = still ? plan.end : Math.min(plan.end, before + delta)
    if (shipping) state.leaving += still ? 10 : delta
    const { time, leaving } = state
    // Packed and waiting: nothing moves, so nothing needs redrawing into the shadow map.
    if (state.packed && leaving === 0) return
    gl.shadowMap.needsUpdate = true

    let seated = 0
    swarm.begin()
    plan.boxes.forEach((box, index) => {
      const { object, tray, mixer } = boxes[index]
      for (const launch of box.launches) if (time >= launch + FLIGHT / plan.pace) seated++
      object.visible = isPresent(box, time)
      if (!object.visible) return
      const yaw = placeBox(plan, index, time, leaving, position)
      object.position.copy(position)
      object.rotation.y = yaw

      if (time >= box.close) closeLid(mixer, clip, time - box.close, box.closed - box.close)
      // Out of sight once the lid is down.
      if (tray) tray.visible = time < box.closed
      if (time >= box.closed) return
      box.cans.forEach((flavor, slot) => {
        const share = placeCan(plan, index, slot, time, swarm.radius, { position, yaw }, canPosition, canRotation)
        if (share < 0) return
        swarm.put(flavor, canPosition, canRotation, Math.min(1, share * 7))
        const cold = box.launches[slot] + 0.7 / plan.pace
        if (before < cold && time >= cold) for (let puff = 0; puff < 3; puff++) mist.current?.puff(canPosition, 0.13)
      })
    })
    swarm.commit()

    if (seated !== state.seated) {
      state.seated = seated
      onProgress(seated / plan.cans)
    }
    if (!state.packed) {
      if (time >= plan.end) {
        state.packed = true
        onPacked()
      }
    }
    if (leaving > 0 && leaving <= delta && !still) {
      for (const { object } of boxes) {
        if (object.visible) for (let puff = 0; puff < 4; puff++) mist.current?.puff(object.position, 0.34)
      }
    }
    if (!state.shipped && leaving > departureTime(plan)) {
      state.shipped = true
      onShipped()
    }
  })

  return (
    <>
      {boxes.map(({ object }) => (
        <primitive key={object.uuid} object={object} />
      ))}
      <primitive object={swarm.group} />
      <Mist ref={mist} />
    </>
  )
}

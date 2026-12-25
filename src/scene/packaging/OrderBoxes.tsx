import { useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import {
  AnimationMixer,
  BufferGeometry,
  Float32BufferAttribute,
  LoopOnce,
  Path,
  Raycaster,
  Vector2,
  type AnimationClip,
  type LineBasicMaterial,
  type LineLoop,
} from 'three'
import type { Order } from '../../store/orders'
import { OrderRoom, type Pick, type RoomEvents } from './orderRoom'
import { SLOT_PITCH } from './packing'
import { MAX_BOXES, SLOTS } from './roomLayout'
import { roomView } from './roomView'
import { useCanSwarm } from './useCanSwarm'
import { BOX, usePackaging } from './usePackaging'

/** Pixels the pointer may wander and still count as a click. */
const SLOP = { mouse: 5, touch: 9 }
/** Just above the cradles, below the rim. */
const OUTLINE_Y = 0.079

function findClip(animations: AnimationClip[], name: string) {
  const clip = animations.find((clip) => clip.name === name)
  if (!clip) throw new Error(`ROJO_Delivery_Box.glb has no ${name} clip`)
  return clip
}

/** Reads the lid's angle from its clip, so the physics lid is where the visible one is. */
function sampleLid(clip: AnimationClip) {
  const track = clip.tracks.find(({ name }) => name === 'Lid_Main.quaternion')
  if (!track) throw new Error('Box_Open does not move Lid_Main')
  const angles = Array.from(track.times, (_, index) => 2 * Math.acos(Math.min(1, Math.abs(track.values[index * 4 + 3]))))
  return (share: number) => {
    const at = Math.min(1, Math.max(0, share)) * (angles.length - 1)
    const index = Math.min(angles.length - 2, Math.floor(at))
    return angles[index] + (angles[index + 1] - angles[index]) * (at - index)
  }
}

/** Shows one clip at a share of its length, once and held on its last frame. */
function pose(mixer: AnimationMixer, clip: AnimationClip, other: AnimationClip, share: number) {
  mixer.clipAction(other).stop()
  const action = mixer.clipAction(clip)
  action.setLoop(LoopOnce, 1)
  action.clampWhenFinished = true
  action.paused = false
  action.play()
  mixer.setTime(share * clip.duration)
}

function createOutline() {
  const [x, z, radius] = [SLOT_PITCH / 2 - 0.004, 0.077, 0.014]
  const path = new Path()
    .moveTo(-x + radius, -z)
    .lineTo(x - radius, -z)
    .quadraticCurveTo(x, -z, x, -z + radius)
    .lineTo(x, z - radius)
    .quadraticCurveTo(x, z, x - radius, z)
    .lineTo(-x + radius, z)
    .quadraticCurveTo(-x, z, -x, z - radius)
    .lineTo(-x, -z + radius)
    .quadraticCurveTo(-x, -z, -x + radius, -z)
  const points = path.getPoints(8).flatMap(({ x, y }) => [x, 0, y])
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
}

export interface RoomHandle {
  clean: () => void
}

interface Props extends RoomEvents {
  ref: Ref<RoomHandle>
  order: Order
  still: boolean
  /** The visitor reached for something. */
  onTouch: () => void
}

/** One order's boxes and cans, to open, empty, scatter and pack again. */
export function OrderBoxes({ ref, order, still, onMessy, onSpotless, onSave, onTouch }: Props) {
  const { model, animations } = usePackaging(BOX, 0.7, 0.3)
  const swarm = useCanSwarm(MAX_BOXES * SLOTS, order.scene.boxes.length <= 3)
  const canvas = useThree((state) => state.gl.domElement)
  const camera = useThree((state) => state.camera)
  const outline = useRef<LineLoop>(null)
  const outlineGeometry = useMemo(() => createOutline(), [])
  /** Frames left to draw after the last change, so nothing stops one frame short. */
  const fresh = useRef(3)

  const open = findClip(animations, 'Box_Open')
  const close = findClip(animations, 'Box_Close')
  // Loaded once per order; from then on the room is the truth and storage follows.
  const [room] = useState(() => new OrderRoom(order, sampleLid(open), still, { onMessy, onSpotless, onSave }))

  const boxes = useMemo(
    () =>
      room.boxes.map(({ id }) => {
        const object = model.clone(true)
        return { id, object, tray: object.getObjectByName('Box_Tray'), mixer: new AnimationMixer(object), shown: -1 }
      }),
    [room, model],
  )

  useImperativeHandle(ref, () => ({ clean: () => room.clean() }), [room])

  useEffect(
    () => () => {
      outlineGeometry.dispose()
      for (const { object, mixer } of boxes) {
        mixer.stopAllAction()
        mixer.uncacheRoot(object)
      }
    },
    [boxes, outlineGeometry],
  )

  // Whatever way the visitor leaves, what they left is saved at rest.
  useEffect(() => {
    const settle = () => room.settle()
    const hide = () => {
      if (document.hidden) room.settle()
    }
    window.addEventListener('beforeunload', settle)
    window.addEventListener('pagehide', settle)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('beforeunload', settle)
      window.removeEventListener('pagehide', settle)
      document.removeEventListener('visibilitychange', hide)
      room.settle(true)
    }
  }, [room])

  useEffect(() => {
    const raycaster = new Raycaster()
    const pointer = new Vector2()
    let press: { id: number; x: number; y: number; slop: number; pick: Pick | null; moving: boolean } | null = null

    const aim = ({ clientX, clientY }: PointerEvent) => {
      const { left, top, width, height } = canvas.getBoundingClientRect()
      pointer.set(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2)
      raycaster.setFromCamera(pointer, camera)
      return raycaster.ray
    }
    const showCursor = (pick: Pick | null) => {
      canvas.style.cursor = pick?.type === 'can' ? 'grab' : pick ? 'pointer' : ''
    }

    const down = (event: PointerEvent) => {
      if (press || event.button !== 0) return
      const touch = event.pointerType !== 'mouse'
      const pick = room.isCleaning ? null : room.pick(aim(event), touch ? 0.042 : undefined)
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, slop: touch ? SLOP.touch : SLOP.mouse, pick, moving: false }
      canvas.setPointerCapture(event.pointerId)
      if (pick) onTouch()
    }
    const move = (event: PointerEvent) => {
      if (!press) {
        if (event.pointerType === 'mouse') showCursor(room.isCleaning ? null : room.pick(aim(event)))
        return
      }
      if (event.pointerId !== press.id) return
      if (!press.moving) {
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < press.slop) return
        press.moving = true
        canvas.style.cursor = 'grabbing'
        if (press.pick && !room.isCleaning) {
          room.point(aim(event))
          room.grab(press.pick)
        }
      }
      if (press.pick) room.point(aim(event))
      else {
        roomView.look((event.clientX - press.x) / canvas.clientHeight, (event.clientY - press.y) / canvas.clientHeight)
        press.x = event.clientX
        press.y = event.clientY
      }
    }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== press?.id) return
      const { pick, moving } = press
      press = null
      if (moving) room.release()
      else if (event.type === 'pointerup' && pick?.type === 'box') room.toggle(pick.box)
      showCursor(event.pointerType === 'mouse' && !room.isCleaning ? room.pick(aim(event)) : null)
    }

    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.style.cursor = ''
    }
  }, [room, canvas, camera, onTouch])

  useFrame(({ gl }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.04)
    if (room.busy) fresh.current = 3

    if (outline.current) {
      const { hover } = room
      const material = outline.current.material as LineBasicMaterial
      easing.damp(material, 'opacity', hover ? 0.85 : 0, still ? 0.001 : 0.09, delta)
      outline.current.visible = material.opacity > 0.01
      if (hover) {
        const { x, z, yaw } = room.boxes[hover.box]
        const across = (hover.slot - (SLOTS - 1) / 2) * SLOT_PITCH
        outline.current.position.set(x + Math.cos(yaw) * across, OUTLINE_Y, z - Math.sin(yaw) * across)
        outline.current.rotation.y = yaw
      }
    }
    // At rest nothing moves, so shadows and instances can be left alone.
    if (fresh.current === 0) return
    fresh.current--
    gl.shadowMap.needsUpdate = true
    room.advance(delta)

    boxes.forEach((view, index) => {
      const box = room.boxes[index]
      view.object.position.set(box.x, 0, box.z)
      view.object.rotation.y = box.yaw
      const share = room.getLidShare(box)
      if (share !== view.shown) {
        // The two clips mirror each other, so a lid can turn back halfway.
        if (box.open) pose(view.mixer, open, close, share)
        else pose(view.mixer, close, open, 1 - share)
        view.shown = share
      }
      // Out of sight while the lid is down.
      if (view.tray) view.tray.visible = box.travel > 0
    })
    swarm.begin()
    for (const { state, box, flavor, position, rotation } of room.cans) {
      if (state !== 'slot' || room.boxes[box].travel > 0) swarm.put(flavor, position, rotation)
    }
    swarm.commit()
  })

  return (
    <>
      {boxes.map(({ id, object }) => (
        <primitive key={id} object={object} />
      ))}
      <primitive object={swarm.group} />
      <lineLoop ref={outline} geometry={outlineGeometry} visible={false}>
        <lineBasicMaterial color="#f4efe8" transparent opacity={0} depthWrite={false} toneMapped={false} />
      </lineLoop>
    </>
  )
}

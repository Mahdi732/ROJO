import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useReducedMotion } from 'motion/react'
import { Fragment, lazy, Suspense, useMemo, useRef, type ComponentProps } from 'react'
import { MathUtils, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Vector3 } from 'three'
import { countCans, type Cart } from '../../store/cart'
import type { Order } from '../../store/orders'
import { LAYER_GLASS } from '../rig'
import { getFrameBounds, useQuality } from '../useQuality'
import { Basket } from './Basket'
import { PackagingSet } from './PackagingSet'
import { PER_BOX } from './packing'
import { PackingLine } from './PackingLine'
import { getBounds } from './roomLayout'
import { roomView } from './roomView'
import { WarmUp } from './WarmUp'

const OrderBoxes = lazy(() => import('./OrderBoxes').then(({ OrderBoxes }) => ({ default: OrderBoxes })))

const FOV = 26
const TAN = Math.tan(MathUtils.degToRad(FOV / 2))

/** Free part of the canvas in pixels, mirroring the layout in index.css. */
function getClearing(width: number, height: number, full: boolean) {
  const stacked = window.matchMedia('(max-width: 819px)').matches
  if (full) return { left: 0, right: width, top: 64, bottom: height - (stacked ? 170 : Math.min(130, height * 0.2)) }
  if (stacked) return { left: 0, right: width, top: 40, bottom: height * 0.43 }
  return { left: 0, right: width * 0.58, top: 0, bottom: height }
}

/** What has to fit, in metres, and how it is looked at. */
function getShot(checkout: boolean, boxes: number, narrow: boolean) {
  if (!checkout) return { width: 0.8, height: 0.56, aim: 0.125, pitch: 0.43 }
  if (boxes === 1 || narrow) return { width: 0.62, height: 0.54, aim: 0.11, pitch: 0.54 }
  if (boxes === 2) return { width: 1.22, height: 0.54, aim: 0.11, pitch: 0.54 }
  return { width: 1.24, height: 0.64, aim: 0.1, pitch: 0.48 }
}

const forward = new Vector3()
const right = new Vector3()
const up = new Vector3()
const corner = new Vector3()

/**
 * Fits a whole order room: the floor cans can roll on, and the open lids at the
 * back. Returns the distance, and the depth to look at so it sits in the middle.
 */
function fitRoom({ boxes: { length }, columns }: Order['scene'] & { columns: number }, tanX: number, tanY: number, pitch: number) {
  const { x, back, front } = getBounds(length, columns)
  // Bounds are for the middle of a can.
  const corners = [-x, x].flatMap((x) => [
    [x * 1.06, 0, back],
    [x * 1.06, 0, front + 0.05],
    // An open lid with its flap up.
    [x * 0.75, 0.31, back + 0.13],
  ])
  forward.set(0, -Math.sin(pitch), -Math.cos(pitch))
  right.set(1, 0, 0)
  up.crossVectors(right, forward)
  let low = back
  let high = front
  let distance = 0
  for (let step = 0; step < 14; step++) {
    const z = (low + high) / 2
    let above = 0
    let below = 0
    distance = 0
    for (const [cx, cy, cz] of corners) {
      corner.set(cx, cy, cz - z)
      const depth = corner.dot(forward)
      const rise = corner.dot(up)
      distance = Math.max(distance, Math.abs(corner.dot(right)) / tanX - depth)
      if (rise > 0) above = Math.max(above, rise / tanY - depth)
      else below = Math.max(below, -rise / tanY - depth)
    }
    distance = Math.max(distance, above, below)
    // Looking further back leaves less above and more below.
    if (above > below) high = z
    else low = z
  }
  return { distance, z: (low + high) / 2 }
}

/** Frames the basket or the boxes in the clear part of the canvas, and glides between them. */
function Framing({ checkout, boxes, room, narrow, still }: { checkout: boolean; boxes: number; room: Order | null; narrow: boolean; still: boolean }) {
  const { width, height } = useThree((state) => state.size)
  // Worked out when the layout changes, not on every frame.
  const goal = useMemo(() => {
    const clear = getClearing(width, height, checkout || room !== null)
    if (room) clear.top += 20
    const shot = getShot(checkout, boxes, narrow)
    const tall = shot.height / ((clear.bottom - clear.top) / height)
    const wide = shot.width / ((clear.right - clear.left) / height)
    // Several rows are seen from higher up, so open lids do not hide what is behind them.
    const pitch = room && room.scene.boxes.length > room.columns ? 0.86 : 0.66
    const fit = room && fitRoom({ ...room.scene, columns: room.columns }, (TAN * (clear.right - clear.left)) / height, (TAN * (clear.bottom - clear.top)) / height, pitch)
    return {
      distance: fit ? fit.distance : Math.max(tall, wide) / 2 / TAN,
      aim: fit ? 0 : shot.aim,
      depth: fit ? fit.z : 0,
      pitch: fit ? pitch : shot.pitch,
      x: (clear.left + clear.right - width) / 2 / width,
      y: (clear.top + clear.bottom - height) / 2 / height,
    }
  }, [width, height, checkout, boxes, room, narrow])
  const view = useRef<Record<'distance' | 'aim' | 'depth' | 'pitch' | 'yaw' | 'x' | 'y', number> | null>(null)

  useFrame(({ camera }, delta) => {
    if (!(camera instanceof PerspectiveCamera)) return
    view.current ??= { ...goal, yaw: 0 }
    const now = view.current
    easing.damp(now, 'distance', goal.distance, still ? 0.001 : 0.3, delta)
    easing.damp(now, 'aim', goal.aim, still ? 0.001 : 0.3, delta)
    easing.damp(now, 'depth', goal.depth, still ? 0.001 : 0.3, delta)
    // Looking around only belongs to the order room, and follows the hand more closely.
    const pitch = room ? goal.pitch + roomView.tilt : goal.pitch
    easing.damp(now, 'pitch', pitch, still ? 0.001 : room ? 0.18 : 0.3, delta)
    easing.damp(now, 'yaw', room ? roomView.yaw : 0, still ? 0.001 : 0.18, delta)
    easing.damp(now, 'x', goal.x, still ? 0.001 : 0.3, delta)
    easing.damp(now, 'y', goal.y, still ? 0.001 : 0.3, delta)
    const out = Math.cos(now.pitch) * now.distance
    camera.position.set(Math.sin(now.yaw) * out, now.aim + Math.sin(now.pitch) * now.distance, now.depth + Math.cos(now.yaw) * out)
    camera.lookAt(0, now.aim, now.depth)
    camera.setViewOffset(width, height, -now.x * width, -now.y * height, width, height)
  }, -1)
  return null
}

/** Reports once its neighbors have loaded and been drawn, slow first frame included. */
function Reveal({ onReady }: { onReady: () => void }) {
  const frames = useRef(0)
  useFrame(() => {
    if (++frames.current === 3) onReady()
  })
  return null
}

function Scene({ cart, order, room, roomEvents, shipping, onOverflow, onProgress, onPacked, onShipped, onReady, onRoomReady, still }: Props & { still: boolean }) {
  // Side by side needs room; on tall screens boxes queue in the middle instead.
  const narrow = useThree(({ size }) => size.width / size.height < 1.1)
  const boxes = Math.ceil(countCans(order ?? {}) / PER_BOX)
  return (
    <>
      <Framing checkout={order !== null} boxes={boxes} room={room} narrow={narrow} still={still} />
      <Suspense fallback={null}>
        <Basket cart={cart} active={order === null && room === null} still={still} onOverflow={onOverflow} />
        <Reveal onReady={onReady} />
      </Suspense>
      <Suspense fallback={null}>
        <WarmUp />
      </Suspense>
      <Suspense fallback={null}>
        {order && (
          <PackingLine
            order={order}
            narrow={narrow}
            shipping={shipping}
            still={still}
            onProgress={onProgress}
            onPacked={onPacked}
            onShipped={onShipped}
          />
        )}
      </Suspense>
      <Suspense fallback={null}>
        {room && (
          <Fragment key={room.id}>
            <OrderBoxes order={room} still={still} {...roomEvents} />
            <Reveal onReady={onRoomReady} />
          </Fragment>
        )}
      </Suspense>
    </>
  )
}

interface Props {
  cart: Cart
  /** The order being packed, or null while still in the cart. */
  order: Cart | null
  /** The past order being looked at, if any. */
  room: Order | null
  roomEvents: Omit<ComponentProps<typeof OrderBoxes>, 'order' | 'still'>
  shipping: boolean
  onOverflow: (overflowing: boolean) => void
  onProgress: (share: number) => void
  onPacked: () => void
  onShipped: () => void
  /** The basket is on screen. */
  onReady: () => void
  /** The past order is on screen. */
  onRoomReady: () => void
}

/** The one canvas behind Cart, Checkout and Orders. */
export default function BagStage(props: Props) {
  const still = useReducedMotion() ?? false
  const { quality, dpr, stepDown } = useQuality('bag')
  // A bigger room needs a wider pool of light.
  const spread = props.room && props.room.scene.boxes.length > 2 ? 0.52 : 0.36

  return (
    <Canvas
      shadows={{ type: PCFShadowMap }}
      dpr={dpr}
      camera={{ fov: FOV, near: 0.3, far: 12, position: [0, 1, 3] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl, camera }) => {
        gl.toneMapping = NeutralToneMapping
        gl.toneMappingExposure = 1.1
        camera.layers.enable(LAYER_GLASS)
        // Redrawn on request: only while something is actually moving.
        gl.shadowMap.autoUpdate = false
        gl.shadowMap.needsUpdate = true
      }}
    >
      <PerformanceMonitor bounds={getFrameBounds} onDecline={stepDown} />
      <PackagingSet quality={quality} still={still} spread={spread} />
      <Scene {...props} still={still} />
    </Canvas>
  )
}

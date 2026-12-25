import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useReducedMotion } from 'motion/react'
import { Suspense, useMemo, useRef } from 'react'
import { MathUtils, NeutralToneMapping, PCFShadowMap, PerspectiveCamera } from 'three'
import { countCans, type Cart } from '../../store/cart'
import { LAYER_GLASS } from '../rig'
import { getFrameBounds, useQuality } from '../useQuality'
import { Basket } from './Basket'
import { PackagingSet } from './PackagingSet'
import { PER_BOX } from './packing'
import { PackingLine } from './PackingLine'
import { WarmUp } from './WarmUp'

const FOV = 26
const TAN = Math.tan(MathUtils.degToRad(FOV / 2))

/** Free part of the canvas in pixels, mirroring the layout in index.css. */
function getClearing(width: number, height: number, checkout: boolean) {
  const stacked = window.matchMedia('(max-width: 819px)').matches
  if (checkout) return { left: 0, right: width, top: 64, bottom: height - (stacked ? 170 : Math.min(130, height * 0.2)) }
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

/** Frames the basket or the boxes in the clear part of the canvas, and glides between them. */
function Framing({ checkout, boxes, narrow, still }: { checkout: boolean; boxes: number; narrow: boolean; still: boolean }) {
  const { width, height } = useThree((state) => state.size)
  // Worked out when the layout changes, not on every frame.
  const goal = useMemo(() => {
    const clear = getClearing(width, height, checkout)
    const shot = getShot(checkout, boxes, narrow)
    const tall = shot.height / ((clear.bottom - clear.top) / height)
    const wide = shot.width / ((clear.right - clear.left) / height)
    return {
      distance: Math.max(tall, wide) / 2 / TAN,
      aim: shot.aim,
      pitch: shot.pitch,
      x: (clear.left + clear.right - width) / 2 / width,
      y: (clear.top + clear.bottom - height) / 2 / height,
    }
  }, [width, height, checkout, boxes, narrow])
  const view = useRef<Record<'distance' | 'aim' | 'pitch' | 'x' | 'y', number> | null>(null)

  useFrame(({ camera }, delta) => {
    if (!(camera instanceof PerspectiveCamera)) return
    view.current ??= { ...goal }
    const now = view.current
    easing.damp(now, 'distance', goal.distance, still ? 0.001 : 0.3, delta)
    easing.damp(now, 'aim', goal.aim, still ? 0.001 : 0.3, delta)
    easing.damp(now, 'pitch', goal.pitch, still ? 0.001 : 0.3, delta)
    easing.damp(now, 'x', goal.x, still ? 0.001 : 0.3, delta)
    easing.damp(now, 'y', goal.y, still ? 0.001 : 0.3, delta)
    camera.position.set(0, now.aim + Math.sin(now.pitch) * now.distance, Math.cos(now.pitch) * now.distance)
    camera.lookAt(0, now.aim, 0)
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

function Scene({ cart, order, shipping, onOverflow, onProgress, onPacked, onShipped, onReady, still }: Props & { still: boolean }) {
  // Side by side needs room; on tall screens boxes queue in the middle instead.
  const narrow = useThree(({ size }) => size.width / size.height < 1.1)
  const boxes = Math.ceil(countCans(order ?? {}) / PER_BOX)
  return (
    <>
      <Framing checkout={order !== null} boxes={boxes} narrow={narrow} still={still} />
      <Suspense fallback={null}>
        <Basket cart={cart} active={order === null} still={still} onOverflow={onOverflow} />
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
    </>
  )
}

interface Props {
  cart: Cart
  /** The order being packed, or null while still in the cart. */
  order: Cart | null
  shipping: boolean
  onOverflow: (overflowing: boolean) => void
  onProgress: (share: number) => void
  onPacked: () => void
  onShipped: () => void
  /** The basket is on screen. */
  onReady: () => void
}

/** The one canvas behind Cart and Checkout. */
export default function BagStage(props: Props) {
  const still = useReducedMotion() ?? false
  const { quality, dpr, stepDown } = useQuality('bag')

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
      <PackagingSet quality={quality} still={still} />
      <Scene {...props} still={still} />
    </Canvas>
  )
}

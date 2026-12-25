import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useReducedMotion } from 'motion/react'
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ACESFilmicToneMapping, MathUtils, type Group } from 'three'
import { CAMERA_FOV, CAMERA_Z, getLayout } from './composition'
import { CanTrio } from './CanTrio'
import { GlassAccents } from './GlassAccents'
import { detectQuality } from './quality'
import { RefractionPass } from './RefractionPass'
import { LAYER_GLASS, rig } from './rig'
import { SteadyClock } from './SteadyClock'
import { StudioLighting } from './StudioLighting'

/** Fits the composition to the viewport and applies the clamped drag tilt. */
function DragRig({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null)
  const aspect = useThree((state) => state.size.width / state.size.height)
  const { fit, y } = getLayout(aspect)

  useFrame((_, delta) => {
    const { current, target, held } = rig.drag
    easing.damp2(current, target, held ? 0.12 : 0.55, Math.min(delta, 0.05))
    group.current?.rotation.set(-current.y * 0.09, current.x * 0.2, 0)
  })

  return (
    <group ref={group} scale={fit} position-y={y}>
      {children}
    </group>
  )
}

interface Props {
  active: number
  running: boolean
}

export default function Stage({ active, running }: Props) {
  const still = useReducedMotion() ?? false
  const [quality, setQuality] = useState(detectQuality)
  const [maxDpr, setMaxDpr] = useState(quality === 'high' ? 2 : 1.5)
  const origin = useRef({ x: 0, y: 0, dragX: 0, dragY: 0 })

  // Shed resolution first, then real refraction, if the device cannot keep up.
  const stepDown = () => {
    if (document.hidden) return
    const dpr = Math.min(window.devicePixelRatio, maxDpr)
    if (dpr > 1) setMaxDpr(dpr > 1.5 ? 1.5 : 1)
    else setQuality('low')
  }

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const { current, target } = rig.drag
    target.copy(current)
    rig.drag.held = true
    origin.current = { x: event.clientX, y: event.clientY, dragX: current.x, dragY: current.y }
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!rig.drag.held) return
    const { x, y, dragX, dragY } = origin.current
    const reach = Math.min(window.innerWidth * 0.32, 420)
    rig.drag.target.set(
      MathUtils.clamp(dragX + (event.clientX - x) / reach, -1, 1),
      MathUtils.clamp(dragY - (event.clientY - y) / reach, -1, 1),
    )
  }

  const release = () => {
    rig.drag.held = false
    rig.drag.target.set(0, 0)
  }

  return (
    <div
      className="stage"
      role="img"
      aria-label="Three ROJO cans floating inside a glass ring"
      onPointerDown={grab}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <Canvas
        frameloop={running ? 'always' : 'never'}
        dpr={[1, maxDpr]}
        camera={{ fov: CAMERA_FOV, position: [0, 0, CAMERA_Z], near: 5, far: 50 }}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = ACESFilmicToneMapping
          gl.toneMappingExposure = 1.1
          camera.layers.enable(LAYER_GLASS)
        }}
      >
        <SteadyClock />
        <PerformanceMonitor bounds={() => [40, 60]} onDecline={stepDown} />
        <StudioLighting />
        <DragRig>
          <CanTrio active={active} quality={quality} still={still} />
          <GlassAccents quality={quality} still={still} />
        </DragRig>
        {quality === 'high' && <RefractionPass active={active} />}
      </Canvas>
    </div>
  )
}

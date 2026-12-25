import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useReducedMotion } from 'motion/react'
import { useRef, useState, type PointerEvent } from 'react'
import { ACESFilmicToneMapping } from 'three'
import { orbit, ORBIT_CAMERA, ORBIT_FOV } from './orbit'
import { OrbitCarousel } from './OrbitCarousel'
import { LAYER_GLASS } from './rig'
import { SteadyClock } from './SteadyClock'
import { StudioLighting } from './StudioLighting'

/** Renders a few frames up front so shaders compile before the section scrolls in. */
function Warmup({ onReady }: { onReady: () => void }) {
  const frames = useRef(0)
  useFrame(() => {
    if (++frames.current === 4) onReady()
  })
  return null
}

interface Props {
  step: number
  onStep: (step: number) => void
  running: boolean
  revealed: boolean
}

export default function FlavorStage({ step, onStep, running, revealed }: Props) {
  const still = useReducedMotion() ?? false
  const [warm, setWarm] = useState(false)
  const [maxDpr, setMaxDpr] = useState(1.5)
  const drag = useRef({ x: 0, target: 0, lastX: 0, lastTime: 0, speed: 0 })

  const stepWidth = () => Math.max(150, Math.min(window.innerWidth * 0.2, 340))

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    orbit.held = true
    orbit.target = orbit.turn
    drag.current = { x: event.clientX, target: orbit.turn, lastX: event.clientX, lastTime: event.timeStamp, speed: 0 }
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!orbit.held) return
    const state = drag.current
    const elapsed = event.timeStamp - state.lastTime
    if (elapsed > 0) state.speed = (event.clientX - state.lastX) / elapsed
    state.lastX = event.clientX
    state.lastTime = event.timeStamp
    orbit.target = state.target - (event.clientX - state.x) / stepWidth()
    onStep(Math.round(orbit.target))
  }

  const release = (event: PointerEvent<HTMLDivElement>) => {
    if (!orbit.held) return
    orbit.held = false
    // A quick flick carries one step further than the finger did.
    const settled = event.timeStamp - drag.current.lastTime > 80
    const flick = settled ? 0 : Math.max(-0.5, Math.min(0.5, (-drag.current.speed * 160) / stepWidth()))
    onStep(Math.round(orbit.target + flick))
  }

  return (
    <div
      className="stage flavors__stage"
      role="img"
      aria-label="Five ROJO cans on glass plinths, arranged in a curved orbit"
      onPointerDown={grab}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <Canvas
        frameloop={running || !warm ? 'always' : 'never'}
        dpr={[1, maxDpr]}
        camera={{ fov: ORBIT_FOV, position: [...ORBIT_CAMERA], near: 5, far: 60 }}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = ACESFilmicToneMapping
          gl.toneMappingExposure = 1.1
          camera.layers.enable(LAYER_GLASS)
          camera.lookAt(0, 0, 0)
        }}
      >
        <SteadyClock />
        <Warmup onReady={() => setWarm(true)} />
        <PerformanceMonitor bounds={() => [40, 60]} onDecline={() => !document.hidden && setMaxDpr(1)} />
        <StudioLighting />
        <OrbitCarousel step={step} revealed={revealed} still={still} />
      </Canvas>
    </div>
  )
}

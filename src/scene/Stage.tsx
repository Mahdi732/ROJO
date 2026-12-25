import { PerformanceMonitor } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useReducedMotion } from 'motion/react'
import { Suspense, useRef, useState, type PointerEvent } from 'react'
import { ACESFilmicToneMapping, MathUtils } from 'three'
import { FLAVORS, HERO_FLAVORS } from '../config/flavors'
import { Can } from './Can'
import { CAMERA_FOV, CAMERA_Z } from './composition'
import { FloorReflection } from './FloorReflection'
import { GlassRing } from './GlassRing'
import { orbit } from './orbit'
import { Plinths } from './Plinths'
import { detectQuality } from './quality'
import { RefractionPass } from './RefractionPass'
import { LAYER_GLASS, rig } from './rig'
import { Spotlight } from './Spotlight'
import { StageRig } from './StageRig'
import { SteadyClock } from './SteadyClock'
import { StudioLighting } from './StudioLighting'

interface Props {
  heroIndex: number
  /** Index into FLAVORS of the active carousel can. */
  flavorIndex: number
  step: number
  onStep: (step: number) => void
  running: boolean
}

/** Horizontal travel that turns the carousel by one can. */
const stepWidth = () => MathUtils.clamp(window.innerWidth * 0.2, 150, 340)

/** The one canvas behind both the hero and the flavor carousel. */
export default function Stage({ heroIndex, flavorIndex, step, onStep, running }: Props) {
  const still = useReducedMotion() ?? false
  const [quality, setQuality] = useState(detectQuality)
  const [maxDpr, setMaxDpr] = useState(quality === 'high' ? 2 : 1.5)
  const grip = useRef({ x: 0, y: 0, dragX: 0, dragY: 0, turn: 0, lastX: 0, lastTime: 0, speed: 0 })

  // Shed resolution first, then real refraction, if the device cannot keep up.
  const stepDown = () => {
    if (document.hidden) return
    const dpr = Math.min(window.devicePixelRatio, maxDpr)
    if (dpr > 1) setMaxDpr(dpr > 1.5 ? 1.5 : 1)
    else setQuality('low')
  }

  // The same drag tilts the hero trio, or turns the carousel, depending on scroll.
  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const { current, target } = rig.drag
    grip.current = {
      x: event.clientX,
      y: event.clientY,
      dragX: current.x,
      dragY: current.y,
      turn: orbit.turn,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      speed: 0,
    }
    if (rig.progress > 0.5) {
      orbit.held = true
      orbit.target = orbit.turn
    } else {
      rig.drag.held = true
      target.copy(current)
    }
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const state = grip.current
    if (rig.drag.held) {
      const reach = Math.min(window.innerWidth * 0.32, 420)
      rig.drag.target.set(
        MathUtils.clamp(state.dragX + (event.clientX - state.x) / reach, -1, 1),
        MathUtils.clamp(state.dragY - (event.clientY - state.y) / reach, -1, 1),
      )
    }
    if (orbit.held) {
      const elapsed = event.timeStamp - state.lastTime
      if (elapsed > 0) state.speed = (event.clientX - state.lastX) / elapsed
      state.lastX = event.clientX
      state.lastTime = event.timeStamp
      orbit.target = state.turn - (event.clientX - state.x) / stepWidth()
      onStep(Math.round(orbit.target))
    }
  }

  const release = (event: PointerEvent<HTMLDivElement>) => {
    rig.drag.held = false
    rig.drag.target.set(0, 0)
    if (!orbit.held) return
    orbit.held = false
    // A quick flick carries one step further than the finger did.
    const paused = event.timeStamp - grip.current.lastTime > 80
    const flick = paused ? 0 : MathUtils.clamp((-grip.current.speed * 160) / stepWidth(), -0.5, 0.5)
    onStep(Math.round(orbit.target + flick))
  }

  return (
    <div
      className="stage"
      role="img"
      aria-label="ROJO cans in a crimson studio. Drag to turn them."
      onPointerDown={grab}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <Canvas
        frameloop={running ? 'always' : 'never'}
        dpr={[1, maxDpr]}
        camera={{ fov: CAMERA_FOV, position: [0, 0, CAMERA_Z], near: 4, far: 60 }}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = ACESFilmicToneMapping
          gl.toneMappingExposure = 1.1
          camera.layers.enable(LAYER_GLASS)
        }}
      >
        <SteadyClock />
        <PerformanceMonitor bounds={() => [40, 60]} onDecline={stepDown} />
        <StageRig heroIndex={heroIndex} step={step} still={still} />
        <StudioLighting />

        {HERO_FLAVORS.map((flavor, index) => (
          <Can key={flavor.id} index={index} quality={quality} still={still} />
        ))}
        {/* The rest load behind the hero, without holding it up. */}
        <Suspense fallback={null}>
          {FLAVORS.slice(HERO_FLAVORS.length).map((flavor, index) => (
            <Can key={flavor.id} index={HERO_FLAVORS.length + index} quality={quality} still={still} />
          ))}
        </Suspense>

        <GlassRing quality={quality} still={still} />
        <FloorReflection />
        <Plinths quality={quality} glow={FLAVORS[flavorIndex].glow.core} still={still} />
        <Spotlight still={still} />
        {quality === 'high' && (
          <RefractionPass
            heroGlow={HERO_FLAVORS[heroIndex].glow.core}
            flavorGlow={FLAVORS[flavorIndex].glow.core}
          />
        )}
      </Canvas>
    </div>
  )
}

import { useGLTF } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useReducedMotion } from 'motion/react'
import { Suspense, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { NeutralToneMapping, MathUtils, type Group } from 'three'
import { SceneBoundary } from '../components/SceneBoundary'
import type { Flavor } from '../config/flavors'
import { ExploreSet } from './ExploreSet'
import { createGlass } from './glass'
import { ARRANGEMENTS, getExploreLayout } from './arrangements'
import { Ingredients } from './Ingredients'
import { prepareCan } from './prepareCan'
import { detectQuality } from './quality'
import { LAYER_GLASS } from './rig'

const FOV = 30
const DISTANCE = 5 / Math.tan((FOV * Math.PI) / 360)
const CAN_HEIGHT = 6.4

/** `push` is rotation still owed from dragging, eased out over a few frames. */
const spin = { push: 0, held: false }

/** x, y, radius: stray drops of water between the ingredients. */
const DROPLETS = [
  [-2.2, 0.12, 0.08],
  [-2.48, 0.3, 0.045],
  [3.2, 0.44, 0.05],
  [3.36, 0.33, 0.03],
  [1.93, -1.08, 0.085],
  [2.17, -0.9, 0.03],
  [3.63, -1.97, 0.07],
  [3.78, -1.8, 0.035],
] as const

function Turntable({ model, still, closing }: { model: string; still: boolean; closing: boolean }) {
  const source = useGLTF(model, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const pose = useRef<Group>(null)
  const turntable = useRef<Group>(null)
  const motion = useRef({ settled: still ? 1 : 0, turn: 0 })

  const can = useMemo(
    () =>
      prepareCan(
        source.scene,
        createGlass('low', { ior: 1.333, bend: 0, absorb: [0.7, 0.7, 0.7], roughness: 0.05, reflect: 0.9 }),
        anisotropy,
      ),
    [source, anisotropy],
  )

  useFrame(({ clock }, rawDelta) => {
    if (!pose.current || !turntable.current) return
    const delta = Math.min(rawDelta, 0.05)
    const state = motion.current
    const eased = spin.push * Math.min(1, delta * 12)
    spin.push -= eased
    state.turn += eased
    easing.damp(state, 'settled', closing ? 0.55 : 1, still ? 0.001 : closing ? 0.14 : 0.34, delta)

    const time = still ? 0 : clock.elapsedTime
    const { settled } = state
    pose.current.position.y = 0.12 - (1 - settled) * 0.9 + Math.sin(time * 0.7) * 0.05
    pose.current.scale.setScalar(CAN_HEIGHT * MathUtils.lerp(0.84, 1, settled))
    // It settles label-forward, then sways a little so the metal stays alive.
    turntable.current.rotation.y = state.turn + 0.03 - (1 - settled) * 1.5 + Math.sin(time * 0.42) * 0.14
  })

  return (
    <group ref={pose} rotation={[0.1, 0, -0.065, 'ZXY']}>
      <group ref={turntable}>
        <primitive object={can} />
      </group>
    </group>
  )
}

function Droplets({ still }: { still: boolean }) {
  const root = useRef<Group>(null)
  const water = useMemo(() => createGlass('low', { ior: 1.333, bend: 0, absorb: [0.5, 0.6, 0.6], reflect: 1.6 }), [])
  useFrame(({ clock }) => {
    if (still) return
    root.current?.children.forEach((drop, index) => {
      drop.position.y = DROPLETS[index][1] + Math.sin(clock.elapsedTime * 0.8 + index * 1.7) * 0.05
    })
  })
  return (
    <group ref={root}>
      {DROPLETS.map(([x, y, radius]) => (
        <mesh key={x} position={[x, y, 0.4]} scale={radius} material={water}>
          <sphereGeometry args={[1, 24, 18]} />
        </mesh>
      ))}
    </group>
  )
}

/** Scales the composition to the canvas, and leans it slightly with the drag for depth. */
function Composition({ children }: { children: ReactNode }) {
  const { width, height } = useThree((state) => state.size)
  const { unit, drop } = getExploreLayout(width, height)
  const scale = (unit * 10) / height
  const root = useRef<Group>(null)
  useFrame((_, delta) => {
    if (root.current) easing.damp(root.current.rotation, 'y', MathUtils.clamp(spin.push * 0.5, -0.22, 0.22), 0.3, delta)
  })
  return (
    <group ref={root} scale={scale} position-y={-drop * scale}>
      {children}
    </group>
  )
}

interface Props {
  flavor: Flavor
  closing: boolean
  leaders: RefObject<SVGSVGElement | null>
}

export default function ExploreCan({ flavor, closing, leaders }: Props) {
  const still = useReducedMotion() ?? false
  const [quality] = useState(detectQuality)
  const arrangement = ARRANGEMENTS[flavor.id]
  const sheen = useMemo(() => [flavor.floorTint, ...arrangement.sheen] as const, [flavor, arrangement])

  const release = () => {
    spin.held = false
  }

  return (
    <div
      className="stage explore__stage"
      role="img"
      aria-label={`${flavor.name} can with its ingredients floating around it. Drag to turn the can.`}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        spin.held = true
      }}
      onPointerMove={(event) => {
        if (spin.held) spin.push += event.movementX * 0.011
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <Canvas
        dpr={[1, quality === 'high' ? 2 : 1.5]}
        camera={{ fov: FOV, position: [0, 0, DISTANCE], near: 5, far: 60 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl, camera }) => {
          // Keeps oranges orange, where ACES would push them to red.
          gl.toneMapping = NeutralToneMapping
          gl.toneMappingExposure = 1.1
          // The ice samples a copy of the scene; phones get a smaller one.
          gl.transmissionResolutionScale = quality === 'high' ? 1 : 0.5
          camera.layers.enable(LAYER_GLASS)
        }}
      >
        <ExploreSet studio={flavor.studio} sheen={sheen} still={still} />
        <Composition>
          <Turntable model={flavor.model} still={still} closing={closing} />
          <Droplets still={still} />
          {/* Fetched on first open and cached; the can never waits for them. */}
          <SceneBoundary>
            <Suspense fallback={null}>
              <Ingredients
                arrangement={arrangement}
                quality={quality}
                still={still}
                closing={closing}
                leaders={leaders}
              />
            </Suspense>
          </SceneBoundary>
        </Composition>
      </Canvas>
    </div>
  )
}

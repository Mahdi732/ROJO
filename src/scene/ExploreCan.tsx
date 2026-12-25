import { PerformanceMonitor, useGLTF } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useReducedMotion } from 'motion/react'
import { Suspense, useLayoutEffect, useMemo, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { MathUtils, NeutralToneMapping, Object3D, Quaternion, Vector3, type Group, type InstancedMesh } from 'three'
import { SceneBoundary } from '../components/SceneBoundary'
import type { Flavor } from '../config/flavors'
import { ExploreSet } from './ExploreSet'
import { createGlass } from './glass'
import { ARRANGEMENTS, DROPLETS, getExploreLayout } from './arrangements'
import { Ingredients } from './Ingredients'
import { prepareCan } from './prepareCan'
import { LAYER_GLASS } from './rig'
import { getFrameBounds, useQuality } from './useQuality'
import { CAN_HEIGHT, CAN_Y, getCanPose, resetTumble, stepTumble, tumble } from './tumble'

const FOV = 30
const DISTANCE = 5 / Math.tan((FOV * Math.PI) / 360)
/** Pixels of drag per radian, in composition units: the surface keeps up with the finger. */
const GRIP = 1.3

const canPose = new Quaternion()
const sway = new Quaternion()
const UP = new Vector3(0, 1, 0)
const droplet = new Object3D()

function Turntable({ model, still, closing }: { model: string; still: boolean; closing: boolean }) {
  const source = useGLTF(model, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const root = useRef<Group>(null)
  const motion = useRef({ settled: still ? 1 : 0, idle: 0 })

  const can = useMemo(
    () =>
      prepareCan(
        source.scene,
        createGlass('low', { ior: 1.333, bend: 0, absorb: [0.7, 0.7, 0.7], roughness: 0.05, reflect: 0.9 }),
        anisotropy,
      ),
    [source, anisotropy],
  )

  useFrame((_, rawDelta) => {
    if (!root.current) return
    const delta = Math.min(rawDelta, 0.05)
    const state = motion.current
    stepTumble(delta, still)
    easing.damp(state, 'settled', closing ? 0.55 : 1, still ? 0.001 : closing ? 0.14 : 0.34, delta)
    // The idle sway holds its breath while the can is being handled.
    if (!still && !tumble.held) state.idle += delta

    const { settled, idle } = state
    root.current.position.y = CAN_Y - (1 - settled) * 0.9 + Math.sin(idle * 0.7) * 0.05
    root.current.scale.setScalar(CAN_HEIGHT * MathUtils.lerp(0.84, 1, settled))
    // It settles label-forward, then sways a little so the metal stays alive.
    sway.setFromAxisAngle(UP, 0.03 - (1 - settled) * 1.5 + Math.sin(idle * 0.42) * 0.14)
    root.current.quaternion.copy(getCanPose(canPose)).multiply(sway)
  })

  return (
    <group ref={root}>
      <primitive object={can} />
    </group>
  )
}

/** One draw call for all the water in the air. */
function Droplets({ still }: { still: boolean }) {
  const mesh = useRef<InstancedMesh>(null)
  const water = useMemo(() => createGlass('low', { ior: 1.333, bend: 0, absorb: [0.4, 0.45, 0.45], reflect: 4 }), [])
  useFrame(({ clock }) => {
    if (!mesh.current) return
    const time = still ? 0 : clock.elapsedTime
    DROPLETS.forEach(([x, y, z, radius], index) => {
      droplet.position.set(x, y + Math.sin(time * 0.8 + index * 1.7) * 0.05, z).add(tumble.bodies[index + 4].offset)
      droplet.scale.set(radius, radius * 1.08, radius)
      droplet.updateMatrix()
      mesh.current?.setMatrixAt(index, droplet.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, DROPLETS.length]} material={water} frustumCulled={false}>
      <sphereGeometry args={[1, 24, 18]} />
    </instancedMesh>
  )
}

/** Scales the composition to the canvas. */
function Composition({ children }: { children: ReactNode }) {
  const { width, height } = useThree((state) => state.size)
  const { unit, drop } = getExploreLayout(width, height)
  const scale = (unit * 10) / height
  return (
    <group scale={scale} position-y={-drop * scale}>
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
  const { quality, dpr, stepDown } = useQuality('explore')
  const arrangement = ARRANGEMENTS[flavor.id]
  const sheen = useMemo(() => [flavor.floorTint, ...arrangement.sheen] as const, [flavor, arrangement])

  const grip = useRef({ id: -1, x: 0, y: 0 })

  // Before the canvas draws its first frame.
  useLayoutEffect(() => resetTumble(arrangement), [arrangement])

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    // One finger or the main button turns the can; the rest are ignored.
    if (tumble.held || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    grip.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    tumble.owed.set(0, 0)
    tumble.held = true
  }

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const last = grip.current
    if (!tumble.held || event.pointerId !== last.id) return
    const { width, height } = event.currentTarget.getBoundingClientRect()
    const reach = getExploreLayout(width, height).unit * GRIP
    tumble.owed.x += (event.clientX - last.x) / reach
    tumble.owed.y += (event.clientY - last.y) / reach
    last.x = event.clientX
    last.y = event.clientY
  }

  const release = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === grip.current.id) tumble.held = false
  }

  return (
    <div
      className="stage explore__stage"
      role="img"
      aria-label={`${flavor.name} can with its ingredients floating around it. Drag in any direction to inspect the can.`}
      onPointerDown={grab}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <Canvas
        dpr={dpr}
        camera={{ fov: FOV, position: [0, 0, DISTANCE], near: 5, far: 60 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl, camera }) => {
          // Keeps oranges orange, where ACES would push them to red.
          gl.toneMapping = NeutralToneMapping
          gl.toneMappingExposure = 1.1
          // The ice bends a copy of the scene, and blurs it anyway: a small one looks the same.
          gl.transmissionResolutionScale = quality === 'high' ? 0.4 : 0.3
          camera.layers.enable(LAYER_GLASS)
        }}
      >
        <PerformanceMonitor bounds={getFrameBounds} onDecline={stepDown} />
        <ExploreSet studio={flavor.studio} sheen={sheen} rim={arrangement.rim ?? 0.5} still={still} />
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

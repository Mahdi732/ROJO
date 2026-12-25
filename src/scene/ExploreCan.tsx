import { useGLTF } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useReducedMotion } from 'motion/react'
import { useMemo, useRef, type PointerEvent } from 'react'
import { ACESFilmicToneMapping, type Group } from 'three'
import { createGlass } from './glass'
import { ORBIT_CAMERA, ORBIT_FOV } from './orbit'
import { prepareCan } from './prepareCan'
import { LAYER_GLASS } from './rig'
import { StudioLighting } from './StudioLighting'

/** `push` is rotation still owed from dragging, eased out over a few frames. */
const spin = { push: 0, held: false }

function Turntable({ model, still }: { model: string; still: boolean }) {
  const source = useGLTF(model, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const { width, height } = useThree((state) => state.size)
  const group = useRef<Group>(null)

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
    if (!group.current) return
    const delta = Math.min(rawDelta, 0.05)
    const eased = spin.push * Math.min(1, delta * 12)
    spin.push -= eased
    group.current.rotation.y += eased + (still || spin.held ? 0 : delta * 0.45)
  })

  return (
    <group scale={Math.min(6.9, (width / height) * 14)} rotation={[0.18, 0, -0.1]}>
      <group ref={group} rotation-y={-0.35}>
        <primitive object={can} />
      </group>
    </group>
  )
}

export default function ExploreCan({ model }: { model: string }) {
  const still = useReducedMotion() ?? false

  const release = () => {
    spin.held = false
  }

  return (
    <div
      className="stage explore__stage"
      role="img"
      aria-label="Rotating can. Drag to turn it."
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
        dpr={[1, 1.5]}
        camera={{ fov: ORBIT_FOV, position: [...ORBIT_CAMERA], near: 5, far: 60 }}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = ACESFilmicToneMapping
          gl.toneMappingExposure = 1.1
          camera.layers.enable(LAYER_GLASS)
          camera.lookAt(0, 0, 0)
        }}
      >
        <StudioLighting />
        <Turntable model={model} still={still} />
      </Canvas>
    </div>
  )
}

import { Sparkles, useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useMemo, useRef } from 'react'
import { Color, LatheGeometry, Vector2, type Group } from 'three'
import { ARC_ORDER, FLAVORS } from '../config/flavors'
import { createGlass } from './glass'
import { CAN_HEIGHT, getOrbitLayout, orbit, ORBIT_RADIUS, orbitAngle, PLINTH_RADIUS, wrap } from './orbit'
import { prepareCan } from './prepareCan'
import { LAYER_GLASS } from './rig'

/** Cans in carousel order, so array index and slot are the same thing. */
const LINEUP = ARC_ORDER.map((index) => FLAVORS[index])
const MODELS = LINEUP.map((flavor) => flavor.model)

const FLOOR_DROP = 1.25
const PLINTH_DEPTH = 0.15

/** A disc with softly rounded rims, so its edges catch the light like real glass. */
function createPlinth() {
  const bevel = 0.045
  const r = PLINTH_RADIUS
  const h = PLINTH_DEPTH / 2
  const corner = (y: number, from: number) =>
    Array.from({ length: 5 }, (_, i) => {
      const angle = from + (i / 4) * (Math.PI / 2)
      return new Vector2(r - bevel + Math.cos(angle) * bevel, y + Math.sin(angle) * bevel)
    })
  return new LatheGeometry(
    [new Vector2(0, -h), ...corner(-h + bevel, -Math.PI / 2), ...corner(h - bevel, 0), new Vector2(0, h)],
    96,
  )
}

const floorVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

/** Shadow of the can and its plinth, with a faint bright rim where glass focuses light. */
const shadowFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float shadow = smoothstep(0.62, 0.1, d) * 0.6;
    float caustic = exp(-pow((d - 0.7) * 11.0, 2.0)) * 0.04;
    gl_FragColor = vec4(vec3(1.0, 0.16, 0.14) * caustic, shadow);
  }`

/** Blurred reflection of the can fading down into the polished floor. */
const streakFragment = /* glsl */ `
  uniform vec3 uTint;
  varying vec2 vUv;
  void main() {
    float x = (vUv.x - 0.5) * 2.0;
    float glow = exp(-x * x * 7.0) * smoothstep(1.0, 0.7, vUv.y) * smoothstep(0.0, 0.6, vUv.y) * 0.075;
    gl_FragColor = vec4(uTint * glow, glow * 0.5);
    #include <colorspace_fragment>
  }`

interface Props {
  step: number
  revealed: boolean
  still: boolean
}

export function OrbitCarousel({ step, revealed, still }: Props) {
  const sources = useGLTF(MODELS, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const { width, height } = useThree((state) => state.size)
  const { fit, y } = getOrbitLayout(width, height)

  const cans = useMemo(() => {
    const water = createGlass('low', { ior: 1.333, bend: 0, absorb: [0.7, 0.7, 0.7], roughness: 0.05, reflect: 0.9 })
    return sources.map((gltf) => prepareCan(gltf.scene, water, anisotropy))
  }, [sources, anisotropy])

  const plinth = useMemo(() => createPlinth(), [])
  const glass = useMemo(
    () => ({
      plinth: createGlass('low', { ior: 1.5, bend: 0, absorb: [1.2, 2.6, 2.5], roughness: 0.06, smoke: 0.34, reflect: 0.2 }),
      track: createGlass('low', { ior: 1.5, bend: 0, absorb: [0.1, 0.7, 0.6], smoke: 0.08 }),
    }),
    [],
  )
  const tints = useMemo(() => LINEUP.map(({ floorTint }) => ({ uTint: { value: new Color(floorTint) } })), [])

  const slots = useRef<(Group | null)[]>([])
  const floats = useRef<(Group | null)[]>([])
  const entrance = useRef({ value: 0 })

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    if (!orbit.held) orbit.target = step
    easing.damp(orbit, 'turn', orbit.target, still ? 0.08 : orbit.held ? 0.1 : 0.36, delta)
    easing.damp(entrance.current, 'value', revealed ? 1 : 0, still ? 0.01 : 0.5, delta)

    const arriving = 1 - entrance.current.value
    const time = still ? 0 : clock.elapsedTime
    slots.current.forEach((slot, index) => {
      const float = floats.current[index]
      if (!slot || !float) return
      // Cans swing in from a slightly turned arc and settle onto their plinths.
      const angle = orbitAngle(wrap(index - orbit.turn)) + arriving * 0.35
      const side = Math.sin(angle)
      slot.position.set(side * ORBIT_RADIUS, 0, (Math.cos(angle) - 1) * ORBIT_RADIUS)

      const phase = time * 0.75 + index * 1.9
      float.position.y = CAN_HEIGHT / 2 + 0.17 + Math.sin(phase) * 0.045 + arriving * (0.7 + Math.abs(side) * 0.9)
      float.rotation.set(
        // Leaning toward the camera opens up the lids.
        0.15 + Math.sin(phase * 0.8) * 0.01,
        Math.sin(phase * 0.6) * 0.03 + arriving * 0.9 + (orbit.target - orbit.turn) * 0.35,
        -side * 0.125 - Math.cos(angle) * 0.03 + Math.cos(phase * 0.7) * 0.008,
        'ZXY',
      )
    })
  })

  return (
    <group position-y={y} scale={fit}>
      {cans.map((can, index) => (
        <group
          key={LINEUP[index].id}
          ref={(node) => {
            slots.current[index] = node
          }}
        >
          <group
            ref={(node) => {
              floats.current[index] = node
            }}
            scale={CAN_HEIGHT}
          >
            <primitive object={can} />
          </group>
          <mesh geometry={plinth} material={glass.plinth} layers={LAYER_GLASS} position-y={-PLINTH_DEPTH / 2} renderOrder={1} />

          <mesh rotation-x={-Math.PI / 2} position-y={-FLOOR_DROP} renderOrder={-2}>
            <planeGeometry args={[PLINTH_RADIUS * 3, PLINTH_RADIUS * 3]} />
            <shaderMaterial
              vertexShader={floorVertex}
              fragmentShader={shadowFragment}
              transparent
              premultipliedAlpha
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, -FLOOR_DROP - 1.5, 0]} renderOrder={-3}>
            <planeGeometry args={[2.6, 3]} />
            <shaderMaterial
              vertexShader={floorVertex}
              fragmentShader={streakFragment}
              uniforms={tints[index]}
              transparent
              premultipliedAlpha
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      <mesh
        rotation-x={Math.PI / 2}
        position={[0, -PLINTH_DEPTH / 2, -ORBIT_RADIUS]}
        layers={LAYER_GLASS}
        material={glass.track}
      >
        <torusGeometry args={[ORBIT_RADIUS, 0.045, 16, 220]} />
      </mesh>

      {!still && (
        <Sparkles count={36} position={[0, 3, -0.5]} scale={[6, 6, 3]} size={1.6} speed={0.25} opacity={0.45} color="#ffd9cf" />
      )}
    </group>
  )
}

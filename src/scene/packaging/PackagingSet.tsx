import { Environment, Lightformer, MeshReflectorMaterial, Sparkles } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, DataTexture, LinearFilter, ShaderMaterial, Vector2 } from 'three'
import type { Quality } from '../quality'
import { LAYER_GLASS } from '../rig'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }`

/** The wall and the light cone, centered on whatever the camera is framing. */
const fragmentShader = /* glsl */ `
  uniform vec2 uAspect;
  uniform vec2 uCenter;
  uniform float uTime;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  void main() {
    vec2 p = (vUv - 0.5) * uAspect - uCenter;
    float down = clamp((0.5 - uCenter.y - p.y) / 0.95, 0.0, 1.0);
    vec3 color = mix(vec3(0.0060, 0.0006, 0.0012), vec3(0.05, 0.0052, 0.0082), exp(-pow(length(p / vec2(0.62, 0.6)), 2.0)));
    float across = abs(p.x) / mix(0.1, 0.42, down);
    float haze = 0.84 + 0.32 * noise(vec2(p.x * 7.0, p.y * 4.0 + uTime * 0.05));
    float cone = exp(-pow(across, 2.6)) * pow(1.0 - down, 1.25);
    cone += exp(-pow((across - 0.85) / 0.22, 2.0)) * 0.2 * pow(1.0 - down, 1.1);
    color += vec3(0.15, 0.03, 0.034) * cone * haze;
    color += (hash(gl_FragCoord.xy) - 0.5) * 0.0011;
    gl_FragColor = vec4(max(color, 0.0), 1.0);
    #include <colorspace_fragment>
  }`

/** Where the floor dissolves into the dark, so it never shows an edge. */
function createFloorMask() {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  for (let index = 0; index < size * size; index++) {
    const x = ((index % size) / (size - 1)) * 2 - 1
    const y = (Math.floor(index / size) / (size - 1)) * 2 - 1
    const edge = Math.min(1, Math.max(0, (1 - Math.hypot(x, y)) / 0.75))
    data.fill(255 * edge * edge * (3 - 2 * edge), index * 4, index * 4 + 4)
  }
  const texture = new DataTexture(data, size, size)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Dark oxblood studio around the basket and the boxes, in metres. `spread` widens the light for more boxes. */
export function PackagingSet({ quality, still, spread = 0.36 }: { quality: Quality; still: boolean; spread?: number }) {
  const initial = useMemo(
    () => ({ uAspect: { value: new Vector2(1, 1) }, uCenter: { value: new Vector2() }, uTime: { value: 0 } }),
    [],
  )
  const material = useMemo(
    () => new ShaderMaterial({ vertexShader, fragmentShader, uniforms: initial, depthTest: false, depthWrite: false, toneMapped: false }),
    [initial],
  )
  const mask = useMemo(() => createFloorMask(), [])
  const live = useRef(initial)
  const camera = useThree((state) => state.camera)
  useEffect(
    () => () => {
      material.dispose()
      mask.dispose()
    },
    [material, mask],
  )

  useFrame(({ clock, size }) => {
    const { uAspect, uCenter, uTime } = live.current
    uAspect.value.set(size.width / size.height, 1)
    // The camera shifts its picture off-center (see Framing); the light follows.
    const { elements } = camera.projectionMatrix
    uCenter.value.set((-elements[8] / 2) * (size.width / size.height), -elements[9] / 2)
    uTime.value = still ? 0 : clock.elapsedTime
  })

  // Tinted metal, so even its highlights stay crimson instead of turning grey.
  const floor = { alphaMap: mask, transparent: true, depthWrite: false, metalness: 0.9, envMapIntensity: 0.35 }

  return (
    <>
      {/* Not on the reflected layer: the floor mirrors objects, not the wall. */}
      <mesh material={material} frustumCulled={false} renderOrder={-100} layers={LAYER_GLASS}>
        <planeGeometry args={[2, 2]} />
      </mesh>

      <mesh rotation-x={-Math.PI / 2} renderOrder={-1} receiveShadow>
        <planeGeometry args={[3.6, 3.6]} />
        {quality === 'high' ? (
          <MeshReflectorMaterial
            {...floor}
            color="#40080f"
            roughness={0.6}
            resolution={320}
            blur={[260, 90]}
            mixBlur={1.1}
            mixStrength={4.2}
            mixContrast={1}
            mirror={0}
            depthScale={0}
          />
        ) : (
          <meshStandardMaterial {...floor} color="#40080f" roughness={0.6} />
        )}
      </mesh>

      {!still && <Sparkles count={36} position={[0, 0.5, 0]} scale={[1.1, 0.9, 0.7]} size={0.5} speed={0.12} opacity={0.4} color="#ffe2da" />}

      <spotLight
        position={[0.12, 2.2, 0.5]}
        angle={spread}
        penumbra={1}
        intensity={17}
        color="#ffe0d6"
        castShadow
        shadow-mapSize={1024}
        shadow-camera-near={0.8}
        shadow-camera-far={3}
        shadow-bias={-0.0004}
        shadow-normalBias={0.004}
        shadow-radius={3}
      />
      <directionalLight position={[-2, 2.4, 4]} intensity={2.1} color="#fff1ea" />

      {/* A dark room: only these softboxes show up in the metal, plastic and water. */}
      <Environment resolution={256} frames={1}>
        <color attach="background" args={[new Color('#0a0203')]} />
        <Lightformer form="rect" intensity={3.4} position={[-1, 8, -2]} scale={[7, 4, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={5.5} color="#f4f4ff" position={[-7, 2, 2.5]} scale={[1.1, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={5.5} color="#fff6f0" position={[7, 2.5, 1.5]} scale={[1, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1} color="#fff1e6" position={[-1, 4, 10]} scale={[11, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={6} position={[0, 5, -8]} scale={[9, 1.4, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.5} color="#8a1a20" position={[0, -7, 2]} scale={[13, 13, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  )
}

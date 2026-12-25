import { Sparkles } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { MathUtils, ShaderMaterial, type Group } from 'three'
import { getOrbitLayout } from './orbit'
import { getMorph, LAYER_GLASS } from './rig'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

/** Haze lit by an overhead lamp: a soft cone, two brighter rays, drifting mist. */
const fragmentShader = /* glsl */ `
  uniform float uAlpha;
  uniform float uTime;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  float mist(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1) * 0.3 + noise(p * 4.3) * 0.15; }

  void main() {
    float down = 1.0 - vUv.y;
    float across = abs(vUv.x - 0.5) * 2.0 / mix(0.3, 1.0, down);
    float cone = smoothstep(1.0, 0.25, across);
    float rays = exp(-pow((across - 0.52) / 0.13, 2.0)) * smoothstep(0.0, 0.12, down);
    float fade = pow(1.0 - down, 1.9);
    float drift = mist(vec2(vUv.x * 7.0, vUv.y * 5.0 - uTime * 0.05) + uTime * 0.02);
    float haze = cone * (0.165 + rays * 0.055) * fade * (0.82 + drift * 0.36);
    // Cold vapor curling off the can.
    float vapor = exp(-pow((vUv.x - 0.56) * 5.0, 2.0) - pow((down - 0.44) * 6.5, 2.0));
    haze += vapor * smoothstep(0.45, 0.85, drift) * 0.09;
    // Dither: a haze this faint would band otherwise.
    haze += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(vec3(1.0, 0.93, 0.91) * max(haze, 0.0) * uAlpha, 0.0);
  }`

export function Spotlight({ still }: { still: boolean }) {
  const { width, height } = useThree((state) => state.size)
  const { fit } = getOrbitLayout(width, height)
  const root = useRef<Group>(null)
  const initial = useMemo(() => ({ uAlpha: { value: 0 }, uTime: { value: 0 } }), [])
  const live = useRef(initial)
  // Not in JSX: fiber would copy the uniforms and detach them from the loop below.
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: initial,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [initial],
  )

  useFrame(({ clock }) => {
    const presence = MathUtils.smoothstep(getMorph(), 0.35, 1)
    if (root.current) root.current.visible = presence > 0.01
    live.current.uAlpha.value = presence
    live.current.uTime.value = still ? 0 : clock.elapsedTime
  })

  return (
    <group ref={root}>
      <mesh position={[0, 1.6, -1.3]} scale-x={fit} layers={LAYER_GLASS} renderOrder={-1} material={material}>
        <planeGeometry args={[7.4, 8.6]} />
      </mesh>
      {!still && (
        <Sparkles count={46} position={[0, 1.8, -0.6]} scale={[5.5, 6, 2]} size={1.7} speed={0.2} opacity={0.5} color="#ffe2da" />
      )}
    </group>
  )
}

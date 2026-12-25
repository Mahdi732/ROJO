import { Environment, Lightformer, Sparkles } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, ShaderMaterial, Vector2 } from 'three'
import { getExploreLayout } from './arrangements'

const vertexShader = /* glsl */ `
  uniform vec2 uHalf;
  varying vec2 vPoint;
  void main() {
    vPoint = position.xy * uHalf;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }`

/**
 * The dark studio behind the can, in composition units with the can at the
 * origin. It lives in the scene, not in CSS, so the ice can refract it.
 */
const fragmentShader = /* glsl */ `
  uniform vec2 uHalf;
  uniform vec3 uBeam;
  uniform vec3 uWall;
  uniform vec3 uEdge;
  uniform vec3 uSheen[3];
  uniform float uTime;
  uniform float uMelt;
  uniform float uDrop;
  varying vec2 vPoint;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  float bell(float v, float width) { return exp(-pow(abs(v) / width, 2.0)); }
  float ellipse(vec2 p, vec2 size) { return exp(-pow(length(p / size), 2.6)); }

  void main() {
    vec2 p = vPoint + vec2(0.0, uDrop);
    float down = clamp((5.0 - p.y) / 8.0, 0.0, 1.0);

    // Wall: lit behind the can, near black at the sides.
    vec3 color = mix(uEdge, uWall, bell(p.x, 4.3) * bell(p.y - 0.2, 4.6) * 0.86);
    color *= 1.0 - 0.3 * smoothstep(-1.2, -2.7, p.y);

    // Overhead beam with two brighter rays and slow haze.
    float across = abs(p.x) / mix(1.45, 3.5, down);
    float haze = 0.86 + 0.28 * noise(vec2(p.x * 0.9, p.y * 0.6 + uTime * 0.05));
    float beam = exp(-pow(across, 3.0)) * pow(1.0 - down, 1.5);
    beam += bell(across - 0.95, 0.2) * 0.16 * pow(1.0 - down, 1.2);
    beam += bell(across, 0.42) * 0.3 * pow(1.0 - down, 0.9);
    color += uBeam * beam * 1.12 * haze;

    // Floor: a pool of light that sinks into the dark, then what it mirrors.
    float ground = smoothstep(-2.75, -3.2, p.y);
    float pool = bell(p.x, 4.5) * mix(1.0, 0.32, smoothstep(-3.2, -4.7, p.y));
    color = mix(color, mix(uEdge, uWall * 1.05, pool), ground);
    // Satin sheen where the beam lands.
    color += uWall * ellipse(p - vec2(0.0, -3.72), vec2(3.3, 0.62)) * (0.75 + 0.15 * noise(vec2(p.x * 1.4, p.y * 9.0)));
    float mirror = smoothstep(-3.95, -4.7, p.y);
    color += uSheen[0] * bell(p.x, 0.95) * mirror * 0.17;
    color += uSheen[1] * bell(p.x + 3.1, 1.1) * mirror * 0.13;
    color += uSheen[2] * bell(p.x - 3.0, 1.0) * mirror * 0.13;

    float shadow = ellipse(p - vec2(-0.1, -3.66), vec2(1.65, 0.25)) * 0.8;
    shadow += ellipse(p - vec2(-3.1, -3.62), vec2(1.45, 0.15)) * 0.4;
    shadow += ellipse(p - vec2(3.0, -3.64), vec2(1.2, 0.15)) * 0.42;
    color *= 1.0 - min(shadow, 0.9);

    // Stacked layout: dissolve into the page before the canvas ends.
    color = mix(color, uEdge, uMelt * smoothstep(-uHalf.y + 1.2, -uHalf.y, vPoint.y));
    // Dither: gradients this dark would band otherwise.
    color += (hash(gl_FragCoord.xy) - 0.5) * 0.0011;
    gl_FragColor = vec4(max(color, 0.0), 1.0);
    #include <colorspace_fragment>
  }`

interface Props {
  studio: { beam: string; wall: string }
  /** Reflections in the floor: can, left group, right group. */
  sheen: readonly [string, string, string]
  /** Strength of the cool strips that outline dark cans. */
  rim: number
  still: boolean
}

/** Backdrop, light and dust of the Explore view. */
export function ExploreSet({ studio, sheen, rim, still }: Props) {
  const { width, height } = useThree((state) => state.size)
  const { stacked, unit, drop } = getExploreLayout(width, height)
  const initial = useMemo(
    () => ({
      uHalf: { value: new Vector2(8.9, 5) },
      uBeam: { value: new Color(studio.beam) },
      uWall: { value: new Color(studio.wall) },
      uEdge: { value: new Color('#0d0304') },
      uSheen: { value: sheen.map((color) => new Color(color)) },
      uTime: { value: 0 },
      uMelt: { value: 0 },
      uDrop: { value: 0 },
    }),
    [studio, sheen],
  )
  // Not in JSX: fiber would copy the uniforms and detach them from the loop below.
  const material = useMemo(
    () => new ShaderMaterial({ vertexShader, fragmentShader, uniforms: initial, depthTest: false, depthWrite: false, toneMapped: false }),
    [initial],
  )
  const live = useRef(initial)

  useFrame(({ clock }) => {
    const { uHalf, uTime, uMelt, uDrop } = live.current
    uHalf.value.set(width / unit / 2, height / unit / 2)
    uTime.value = still ? 0 : clock.elapsedTime
    uMelt.value = stacked ? 1 : 0
    uDrop.value = drop
  })

  return (
    <>
      <mesh material={material} frustumCulled={false} renderOrder={-100}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      {!still && (
        <Sparkles count={40} position={[0, 1.6, -1]} scale={[6, 6.5, 2]} size={1.6} speed={0.18} opacity={0.45} color="#ffe2da" />
      )}

      <directionalLight position={[-3, 7, 8]} intensity={1.7} color="#fff4ec" />
      <directionalLight position={[6, 5, -5]} intensity={2.6} />
      <directionalLight position={[-7, 1, -4]} intensity={0.25} color="#ff6a58" />

      {/* A dark room: only the softboxes below show up in ice, juice and metal. */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={4} position={[-1.5, 8, -3]} scale={[6, 5, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={6} color="#eef5ff" position={[-7, 1.5, 3]} scale={[1.2, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={5.5} color="#eef5ff" position={[7, 2, 2]} scale={[1.1, 9, 1]} target={[0, 0, 0]} />
        {/* Behind the shoulders: cuts dark cans and berries out of the backdrop at any angle */}
        <Lightformer form="rect" intensity={rim * 7} color="#e2eeff" position={[-7, 1, -3.5]} scale={[1.6, 10, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={rim * 7} color="#e2eeff" position={[7, 1, -3.5]} scale={[1.6, 10, 1]} target={[0, 0, 0]} />
        {/* Rear kicker and a small angled catchlight, mostly for the ice */}
        <Lightformer form="rect" intensity={6} color="#eaf3ff" position={[1, 6.5, -7]} scale={[7, 1.6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={5} color="#f4f9ff" position={[4.5, 4.5, 7.5]} scale={[2, 2.6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.2} color="#fff1e6" position={[-1, 3.5, 10]} scale={[11, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.6} color="#a03a34" position={[0, 0, -10]} scale={[16, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.28} color="#8a3034" position={[0, -7, 2]} scale={[13, 13, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.5} color="#e89080" position={[9, -2, 5]} scale={[2.5, 7, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  )
}

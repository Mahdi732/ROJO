import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, DoubleSide, LatheGeometry, MathUtils, ShaderMaterial, Vector2, type Group } from 'three'
import { ARC_ORDER, FLAVORS } from '../config/flavors'
import {
  DIP,
  FLOOR_DROP,
  footprints,
  getOrbitLayout,
  getSlot,
  ORBIT_RADIUS,
  PLINTH_DEPTH,
  PLINTH_RADIUS,
} from './orbit'
import type { Quality } from './quality'
import { getMorph, glassUniforms, LAYER_GLASS } from './rig'

const LINEUP = ARC_ORDER.map((index) => FLAVORS[index])

/** A thick disc with softly rounded rims, standing just below y = 0. */
function createDisc() {
  const bevel = 0.04
  const corner = (y: number, from: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const angle = from + (i / 5) * (Math.PI / 2)
      return new Vector2(PLINTH_RADIUS - bevel + Math.cos(angle) * bevel, y + Math.sin(angle) * bevel)
    })
  return new LatheGeometry(
    [
      new Vector2(0, -PLINTH_DEPTH),
      ...corner(-PLINTH_DEPTH + bevel, -Math.PI / 2),
      ...corner(-bevel, 0),
      new Vector2(0, 0),
    ],
    120,
  )
}

const discVertex = /* glsl */ `
  varying vec3 vPoint;
  varying vec3 vFacet;
  varying vec3 vNormalView;
  varying vec3 vToEye;
  void main() {
    vPoint = position;
    vFacet = normal;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vToEye = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`

/**
 * Smoked glass, shaded the way a photographer lights it: a clear dark top,
 * thin pale lines where the bevels catch the softboxes, and a side wall that
 * bends the crimson floor behind it.
 */
const createDiscFragment = (refractive: boolean) => /* glsl */ `
  uniform sampler2D uScene;
  uniform vec2 uResolution;
  uniform float uFit;
  uniform float uAlpha;
  uniform float uLight;
  varying vec3 vPoint;
  varying vec3 vFacet;
  varying vec3 vNormalView;
  varying vec3 vToEye;

  void main() {
    float flatness = abs(vFacet.y);
    if (!gl_FrontFacing && flatness > 0.9) discard;

    float angle = atan(vPoint.x, vPoint.z);
    float r = length(vPoint.xz) / ${PLINTH_RADIUS.toFixed(3)};
    float top = smoothstep(0.93, 0.995, vFacet.y);
    float bevel = smoothstep(0.12, 0.45, flatness) * (1.0 - smoothstep(0.86, 0.995, flatness));
    float side = 1.0 - smoothstep(0.1, 0.4, flatness);
    float edge = 1.0 - clamp(abs(dot(normalize(vNormalView), normalize(vToEye))), 0.0, 1.0);
    vec3 crimson = vec3(0.36, 0.012, 0.016);
    vec3 pale = vec3(1.0, 0.76, 0.72);

    // Top: clear smoked glass with the can's soft contact shadow and reflection.
    vec3 topColor = vec3(0.018, 0.002, 0.003);
    topColor += pale * 0.028 * smoothstep(0.35, 1.0, r) * (0.55 + 0.45 * cos(angle * 2.0 + 0.8));
    topColor += pale * 0.03 * exp(-pow((r - 0.42) * 9.0, 2.0)) * smoothstep(-0.2, 1.0, cos(angle));
    float topAlpha = 0.24 + 0.42 * exp(-r * r * 5.0);

    // Bevels: fine rim lines, brightest toward the key lights.
    float sweep = 0.5 + 0.5 * cos(angle * 2.0 - 0.5);
    float glint = pow(0.5 + 0.5 * cos(angle - 0.55), 24.0) + pow(0.5 + 0.5 * cos(angle + 0.75), 30.0);
    vec3 rimColor = pale * (0.13 + 0.17 * sweep + 0.5 * glint);
    rimColor *= vFacet.y > 0.0 ? 1.0 : 0.55;

    // Side wall: bent floor light between darker bands.
    float height = clamp(-vPoint.y / ${PLINTH_DEPTH.toFixed(3)}, 0.0, 1.0);
    ${
      refractive
        ? /* glsl */ `
    vec2 bend = vec2(vNormalView.x * -0.07, 0.035 + height * 0.05) * uFit;
    vec3 behind = texture2D(uScene, clamp(gl_FragCoord.xy / uResolution + bend, 0.002, 0.998)).rgb;`
        : /* glsl */ `
    vec3 behind = crimson * 0.45;`
    }
    float patches = smoothstep(0.35, 0.95, 0.5 + 0.5 * sin(angle * 3.0 + 0.6)) * smoothstep(0.0, 0.5, cos(angle));
    vec3 sideColor = behind * vec3(0.5, 0.34, 0.34) + crimson * patches * 0.55 * sin(height * 3.1416);
    sideColor += pale * (0.012 + 0.26 * pow(edge, 3.0)) * (0.4 + 0.6 * smoothstep(0.75, 0.1, height));
    sideColor *= 0.55 + 0.45 * smoothstep(0.0, 0.25, height);

    vec3 color = topColor * top + rimColor * bevel + sideColor * side;
    float alpha = topAlpha * top + 0.62 * bevel + 0.86 * side;
    // The far wall and rim, seen through the disc.
    if (!gl_FrontFacing) {
      color *= 0.5;
      alpha *= 0.3;
    }
    gl_FragColor = vec4(color * uLight, alpha) * uAlpha;
    #include <colorspace_fragment>
  }`

const flatVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

/** A crisp core shadow from the can, ringed by the faint outline of the glass. */
const shadowFragment = /* glsl */ `
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    // 1.0 is the plinth's own radius.
    float d = length(vUv - 0.5) * 4.0;
    float core = smoothstep(1.0, 0.42, d) * 0.66;
    float veil = smoothstep(1.5, 0.3, d) * 0.3;
    float outline = exp(-pow((d - 1.12) * 16.0, 2.0)) * 0.3 + exp(-pow((d - 1.26) * 22.0, 2.0)) * 0.16;
    float caustic = exp(-pow((d - 1.19) * 26.0, 2.0)) * 0.07;
    float shadow = 1.0 - (1.0 - core) * (1.0 - veil) * (1.0 - outline);
    gl_FragColor = vec4(vec3(1.0, 0.16, 0.13) * caustic, shadow) * uAlpha;
  }`

/** Satin floor: the can and its plinth, blurred downward into the dark. */
const reflectionFragment = /* glsl */ `
  uniform vec3 uTint;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    float x = (vUv.x - 0.5) * 2.0;
    float body = exp(-pow(abs(x) * 1.75, 2.6));
    float fade = smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.45, vUv.y);
    float sheen = 0.75 + 0.25 * cos(x * 5.0 + 0.6);
    vec3 satin = mix(uTint, vec3(0.45, 0.32, 0.3), 0.35);
    gl_FragColor = vec4(satin * body * sheen * fade * 0.13, body * fade * 0.06) * uAlpha;
  }`

/** Light the glass throws across the floor, plus the crimson pool under the spotlight. */
const poolFragment = /* glsl */ `
  uniform float uAlpha;
  uniform float uTime;
  uniform vec3 uGlow;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float falloff = smoothstep(1.0, 0.0, length(p * vec2(1.0, 1.05)));
    vec2 q = p * vec2(5.2, 3.4);
    q += 0.55 * sin(q.yx * 1.7 + vec2(uTime * 0.12, 1.3 - uTime * 0.09));
    q += 0.3 * sin(q.yx * 3.1 + vec2(2.1, uTime * 0.1));
    float web = pow(1.0 - abs(sin(q.x + sin(q.y * 1.3))), 7.0) + pow(1.0 - abs(sin(q.y * 1.4 - q.x * 0.6)), 9.0);
    float light = falloff * falloff * (0.16 + web * 0.2);
    gl_FragColor = vec4(uGlow * light, 0.0) * uAlpha;
  }`

/** The track's own thin shadow, following the same dipping curve. */
const trackShadowVertex = /* glsl */ `
  varying float vAcross;
  void main() {
    vec2 spoke = normalize(position.xy);
    vAcross = (length(position.xy) - ${ORBIT_RADIUS.toFixed(3)}) / 0.09;
    vec3 p = position;
    p.z -= ${DIP.depth.toFixed(3)} * smoothstep(${DIP.from.toFixed(3)}, ${DIP.to.toFixed(3)}, abs(atan(spoke.x, -spoke.y)));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`
const trackShadowFragment = /* glsl */ `
  uniform float uAlpha;
  varying float vAcross;
  void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(1.0, 0.0, abs(vAcross)) * 0.34 * uAlpha);
  }`

/**
 * Built by hand rather than in JSX: fiber copies uniform objects it is given,
 * which would cut these materials off from the values animated below.
 */
const flat = (vertexShader: string, fragmentShader: string, uniforms: ShaderMaterial['uniforms']) =>
  new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    toneMapped: false,
  })

export function Plinths({ quality, glow, still }: { quality: Quality; glow: string; still: boolean }) {
  const { width, height } = useThree((state) => state.size)
  const { fit, y } = getOrbitLayout(width, height)
  const root = useRef<Group>(null)
  const slots = useRef<(Group | null)[]>([])
  const reflections = useRef<(Group | null)[]>([])

  const disc = useMemo(() => createDisc(), [])
  const initial = useMemo(
    () => ({
      shared: { uAlpha: { value: 0 }, uTime: { value: 0 } },
      glow: { value: new Color(FLAVORS[0].glow.core) },
      lights: LINEUP.map(() => ({ value: 1 })),
      tints: LINEUP.map(({ floorTint }) => ({ value: new Color(floorTint) })),
    }),
    [],
  )
  // Uniform objects are created once; the render loop writes through this ref.
  const live = useRef(initial)
  const materials = useMemo(() => {
    const { shared, glow, lights, tints } = initial
    const { uAlpha } = shared
    const discFragment = createDiscFragment(quality === 'high')
    return {
      discs: lights.map((uLight) => {
        const material = flat(discVertex, discFragment, { ...glassUniforms, uAlpha, uLight })
        material.side = DoubleSide
        material.forceSinglePass = false
        return material
      }),
      reflections: tints.map((uTint) => flat(flatVertex, reflectionFragment, { uAlpha, uTint })),
      shadow: flat(flatVertex, shadowFragment, { uAlpha }),
      pool: flat(flatVertex, poolFragment, { ...shared, uGlow: glow }),
      trackShadow: flat(trackShadowVertex, trackShadowFragment, { uAlpha }),
    }
  }, [initial, quality])

  const goal = useMemo(() => new Color(glow), [glow])

  useFrame(({ clock }, delta) => {
    const morph = getMorph()
    if (!root.current) return
    root.current.visible = morph > 0.3
    root.current.position.y = y - (1 - morph) * 1.6

    const { shared, glow: pool, lights } = live.current
    shared.uAlpha.value = MathUtils.smoothstep(morph, 0.4, 1)
    shared.uTime.value = still ? 0 : clock.elapsedTime
    pool.value.lerp(goal, 1 - Math.exp(-delta * 4))

    slots.current.forEach((group, index) => {
      const slot = getSlot(index)
      const size = MathUtils.lerp(1, slot.scale, 0.35)
      footprints[index].set(slot.x * fit, (slot.z + ORBIT_RADIUS) * fit, PLINTH_RADIUS * size)
      lights[index].value = Math.min(1, 0.32 + slot.light * 0.7)
      group?.position.set(slot.x, slot.y, slot.z)
      group?.scale.set(size, 1, size)
      reflections.current[index]?.position.set(slot.x, slot.y - FLOOR_DROP - 1.75, slot.z)
    })
  })

  return (
    <group ref={root} scale={fit}>
      {LINEUP.map((flavor, index) => (
        <group key={flavor.id}>
          <group
            ref={(node) => {
              slots.current[index] = node
            }}
          >
            <mesh geometry={disc} layers={LAYER_GLASS} renderOrder={2} material={materials.discs[index]} />
            <mesh rotation-x={-Math.PI / 2} position-y={-FLOOR_DROP} renderOrder={-2} material={materials.shadow}>
              <planeGeometry args={[PLINTH_RADIUS * 4, PLINTH_RADIUS * 4]} />
            </mesh>
          </group>
          <group
            ref={(node) => {
              reflections.current[index] = node
            }}
          >
            <mesh renderOrder={-3} material={materials.reflections[index]}>
              <planeGeometry args={[2.3, 3.5]} />
            </mesh>
          </group>
        </group>
      ))}

      <mesh rotation-x={-Math.PI / 2} position={[0, -FLOOR_DROP, 0.2]} renderOrder={-4} material={materials.pool}>
        <planeGeometry args={[11, 9]} />
      </mesh>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, -FLOOR_DROP, -ORBIT_RADIUS]}
        renderOrder={-2}
        material={materials.trackShadow}
        frustumCulled={false}
      >
        <ringGeometry args={[ORBIT_RADIUS - 0.09, ORBIT_RADIUS + 0.09, 180, 2]} />
      </mesh>
    </group>
  )
}

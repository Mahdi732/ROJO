import {
  Color,
  CustomBlending,
  MeshPhysicalMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Vector3,
} from 'three'
import { DIP } from './orbit'
import type { Quality } from './quality'
import { glassUniforms } from './rig'

interface GlassOptions {
  ior: number
  /** How far refraction bends the view, as a fraction of viewport height at full layout size. */
  bend: number
  /** Beer-Lambert absorption per channel; low red absorption reads as ruby. */
  absorb: [number, number, number]
  roughness?: number
  /** Strength of studio reflections. */
  reflect?: number
  /** Shared with the can this water sits on, so droplets dim with it. */
  shade?: { value: Color }
  /** Turns a torus into a ring whose size, thickness and dip can animate. */
  ring?: RingUniforms
}

export interface RingUniforms {
  uRadius: { value: number }
  uTube: { value: number }
  uDip: { value: number }
  /** Footprints to leave open (x, z, radius), so rods stop at each plinth. */
  uGaps: { value: Vector3[] }
  uGapScale: { value: number }
  /** Clear, softly lit glass instead of ruby, 0..1. */
  uPale: { value: number }
}

/** Rebuilds a torus around its own centerline; +y is the side facing the camera. */
const shapeRing = (source: string) =>
  source
    .replace(
      '#include <common>',
      /* glsl */ `#include <common>
      uniform float uRadius;
      uniform float uTube;
      uniform float uDip;
      uniform float uPale;
      uniform vec3 uGaps[5];
      uniform float uGapScale;
      varying vec2 vRing;
      float dipAt(vec2 p) {
        return uDip * smoothstep(${DIP.from.toFixed(3)}, ${DIP.to.toFixed(3)}, abs(atan(p.x, p.y)));
      }`,
    )
    .replace(
      '#include <begin_vertex>',
      /* glsl */ `
      vec2 spoke = normalize(position.xy);
      // The track links the plinths, and ends at the outermost ones instead of crossing behind the cans.
      float taper = mix(1.0, smoothstep(0.14, 0.3, spoke.y), uPale);
      vec3 transformed = vec3(spoke * uRadius, 0.0) + normal * uTube * taper;
      vRing = transformed.xy;
      // Each rod runs straight from one glass edge to the next, instead of riding over the discs.
      float here = atan(spoke.x, spoke.y);
      vec2 reach = vec2(1e4);
      vec2 dips = vec2(0.0);
      for (int i = 0; i < 5; i++) {
        float ahead = mod(atan(uGaps[i].x, uGaps[i].y) - here, 6.28319);
        // Arc length to this plinth's edge, going one way and then the other.
        vec2 arc = max(vec2(ahead, 6.28319 - ahead) * uRadius - uGaps[i].z * uGapScale, 0.0);
        float level = dipAt(uGaps[i].xy);
        if (arc.x < reach.x) { reach.x = arc.x; dips.x = level; }
        if (arc.y < reach.y) { reach.y = arc.y; dips.y = level; }
      }
      float linked = mix(dips.x, dips.y, reach.x / max(reach.x + reach.y, 0.001));
      transformed.z += mix(dipAt(spoke), linked, clamp(uGapScale, 0.0, 1.0));`,
    )

/**
 * Physically based glass: real IOR refraction with slight dispersion, Fresnel
 * and absorption, over the studio reflections of MeshPhysicalMaterial.
 *
 * It samples one shared buffer (see RefractionPass) that also holds the HTML
 * wordmark, which three's own transmission pass could not see. On low quality
 * there is no buffer, and the glass falls back to blended reflections.
 */
export function createGlass(quality: Quality, options: GlassOptions) {
  const refractive = quality === 'high'
  const ring = Boolean(options.ring)
  const material = new MeshPhysicalMaterial({
    color: new Color('#000'),
    roughness: options.roughness ?? 0.03,
    metalness: 0,
    ior: options.ior,
    envMapIntensity: options.reflect ?? 1.7,
  })

  if (!refractive) {
    material.transparent = true
    material.blending = CustomBlending
    material.blendSrc = OneFactor
    material.blendDst = OneMinusSrcAlphaFactor
  }

  const uniforms = {
    uIor: { value: options.ior },
    uBend: { value: options.bend },
    uAbsorb: { value: new Vector3(...options.absorb) },
    uShade: options.shade ?? { value: new Color('#fff') },
    ...options.ring,
  }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glassUniforms, uniforms)
    if (ring) shader.vertexShader = shapeRing(shader.vertexShader)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uScene;
        uniform vec2 uResolution;
        uniform float uIor;
        uniform float uBend;
        uniform float uFit;
        uniform vec3 uAbsorb;
        uniform vec3 uShade;
        ${ring ? 'varying vec2 vRing; uniform vec3 uGaps[5]; uniform float uGapScale; uniform float uPale; uniform float uRadius;' : ''}
        vec2 bendUv(vec3 view, vec3 n, float ior) {
          vec2 offset = refract(-view, n, 1.0 / ior).xy * uBend * uFit;
          offset.x *= uResolution.y / uResolution.x;
          return clamp(gl_FragCoord.xy / uResolution + offset, 0.002, 0.998);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        ${
          ring
            ? /* glsl */ `
        for (int i = 0; i < 5; i++) {
          if (distance(vRing, uGaps[i].xy) < uGaps[i].z * uGapScale) discard;
        }
        if (uPale > 0.98 && vRing.y < 0.16 * uRadius) discard;
        float rodEdge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float rodDepth = mix(0.3, 1.0, smoothstep(-uRadius, uRadius, vRing.y));
        vec3 rodLight = vec3(0.3, 0.13, 0.13) * (0.22 + smoothstep(0.35, 0.95, rodEdge)) * rodDepth;
        outgoingLight = mix(outgoingLight, min(outgoingLight * 0.35, vec3(0.3)) * rodDepth + rodLight, uPale);`
            : ''
        }
        outgoingLight *= uShade;
        vec3 glassView = normalize(vViewPosition);
        float facing = clamp(dot(normal, glassView), 0.0, 1.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
        vec3 absorbed = exp(-uAbsorb * (0.35 + facing));
        ${
          refractive
            ? /* glsl */ `
        vec3 refracted = vec3(
          texture2D(uScene, bendUv(glassView, normal, uIor - 0.03)).r,
          texture2D(uScene, bendUv(glassView, normal, uIor)).g,
          texture2D(uScene, bendUv(glassView, normal, uIor + 0.03)).b
        );
        gl_FragColor = vec4(refracted * absorbed * (1.0 - fresnel) + outgoingLight, 1.0);`
            : /* glsl */ `
        float glint = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        float body = 0.06 + 0.3 * pow(1.0 - facing, 2.0);
        gl_FragColor = vec4(outgoingLight + absorbed * body * 0.35, clamp(body + glint, 0.0, 1.0));`
        }`,
      )
  }
  material.customProgramCacheKey = () => `rojo-glass-${quality}-${ring}`
  return material
}

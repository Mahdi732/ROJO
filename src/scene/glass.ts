import {
  Color,
  CustomBlending,
  MeshPhysicalMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Vector3,
} from 'three'
import type { Quality } from './quality'
import { glassUniforms } from './rig'

interface GlassOptions {
  ior: number
  /** How far refraction bends the view, as a fraction of viewport height at full layout size. */
  bend: number
  /** Beer-Lambert absorption per channel; low red absorption reads as ruby. */
  absorb: [number, number, number]
  roughness?: number
  /** Extra opacity for tinted glass. Blended (low quality) glass only. */
  smoke?: number
  /** Strength of studio reflections. */
  reflect?: number
}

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
    uSmoke: { value: options.smoke ?? 0 },
  }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glassUniforms, uniforms)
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
        uniform float uSmoke;
        vec2 bendUv(vec3 view, vec3 n, float ior) {
          vec2 offset = refract(-view, n, 1.0 / ior).xy * uBend * uFit;
          offset.x *= uResolution.y / uResolution.x;
          return clamp(gl_FragCoord.xy / uResolution + offset, 0.002, 0.998);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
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
        gl_FragColor = vec4(outgoingLight + absorbed * body * 0.35, clamp(body + uSmoke + glint, 0.0, 1.0));`
        }`,
      )
  }
  material.customProgramCacheKey = () => `rojo-glass-${quality}`
  return material
}

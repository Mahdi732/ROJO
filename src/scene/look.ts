import { Color, type MeshStandardMaterial } from 'three'

/** Per-can grade, animated as cans move between slots. */
export interface Look {
  uShade: { value: Color }
  uRim: { value: Color }
  /** Mip bias that softens the label of distant cans, like shallow focus. */
  uBlur: { value: number }
  /** Pulls metal toward neutral silver, away from the crimson set walls. */
  uSilver: { value: number }
}

export const createLook = (): Look => ({
  uShade: { value: new Color(1, 1, 1) },
  uRim: { value: new Color(0, 0, 0) },
  uBlur: { value: 0 },
  uSilver: { value: 0 },
})

/** Adds the grade to a standard material without touching its base shading. */
export function applyLook(material: MeshStandardMaterial, look: Look) {
  const metal = material.name.startsWith('Aluminium')
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uShade;
        uniform vec3 uRim;
        uniform float uBlur;
        uniform float uSilver;`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #ifdef USE_MAP
          diffuseColor *= texture2D(map, vMapUv, uBlur);
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        ${metal ? 'outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.45, 0.4, 0.15))) * 1.3, uSilver);' : ''}
        float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight = outgoingLight * uShade + uRim * pow(edge, 3.0);
        #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => `rojo-look-${metal}`
}

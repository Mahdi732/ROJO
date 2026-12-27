import { useFBO } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, Color, HalfFloatType, MathUtils, type Mesh, type ShaderMaterial } from 'three'
import { HERO_FLAVORS } from '../config/flavors'
import { getLayout } from './composition'
import { getOrbitLayout } from './orbit'
import { getMorph, glassUniforms, LAYER_BACKDROP, LAYER_GLASS, rig, WORD_FADE, WORD_LIFT } from './rig'

/** Redraws the HTML wordmark, at its measured position, as an alpha mask. */
function drawWordmark(width: number, height: number, origin: DOMRect) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.max(1, Math.round((1024 * height) / width))
  const context = canvas.getContext('2d')
  const word = document.querySelector<HTMLElement>('[data-wordmark]')
  const baseline = word?.querySelector('[data-baseline]')
  // Measure where the word rests, not where the move to Flavors has lifted it to.
  const lift = rig.progress * WORD_LIFT * height
  if (!context || !word || !baseline) return null

  const ratio = canvas.width / width
  const box = word.getBoundingClientRect()
  const style = getComputedStyle(word)
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  // Not every browser can pick the expanded width, so stretch to the real box.
  if ('fontStretch' in context) context.fontStretch = 'expanded'
  context.fillStyle = '#fff'
  context.translate(box.left - origin.left, baseline.getBoundingClientRect().bottom - origin.top + lift)
  context.scale(box.width / context.measureText('ROJO').width, 1)
  context.fillText('ROJO', 0, 0)
  return new CanvasTexture(canvas)
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }`

/** Mirrors `.backdrop--hero`, rebalanced because ACES later shifts both the reds and the ivory. */
const fragmentShader = /* glsl */ `
  uniform sampler2D uWord;
  uniform float uMorph;
  uniform float uProgress;
  uniform vec3 uFlavor;
  uniform vec3 uCore;
  uniform vec3 uEdge;
  uniform vec3 uIvory;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - vec2(0.56, 0.54)) / vec2(0.58, 0.82));
    vec3 color = mix(uCore, uEdge, smoothstep(0.0, 1.0, d)) * 0.74;
    // Flavors: a tighter glow on the wall, then the lit floor below the horizon.
    float wall = length((vUv - vec2(0.5, 0.56)) / vec2(0.42, 0.66));
    float pool = length((vUv - vec2(0.5, 0.27)) / vec2(0.34, 0.3));
    vec3 stage = mix(uFlavor, uEdge, smoothstep(0.0, 0.8, wall)) * smoothstep(0.36, 0.56, vUv.y);
    stage += mix(uFlavor * 0.42, uEdge, smoothstep(0.0, 1.0, pool)) * smoothstep(0.46, 0.34, vUv.y);
    color = mix(color, stage * 0.8, uMorph);
    float word = texture2D(uWord, vUv - vec2(0.0, uProgress * ${WORD_LIFT.toFixed(3)})).a;
    color = mix(color, uIvory * 1.5, word * clamp(1.0 - uProgress * ${WORD_FADE.toFixed(3)}, 0.0, 1.0));
    gl_FragColor = vec4(color, 1.0);
  }`

/**
 * Renders everything except glass, plus a copy of the HTML background, into
 * the buffer that all glass materials refract.
 */
interface Props {
  /** Glow of the hero flavor and of the carousel flavor. */
  heroGlow: string
  flavorGlow: string
}

export function RefractionPass({ heroGlow, flavorGlow }: Props) {
  const size = useThree((state) => state.size)
  const canvas = useThree((state) => state.gl.domElement)
  const buffer = useFBO(Math.round(size.width * 0.8), Math.round(size.height * 0.8), {
    type: HalfFloatType,
    samples: 2,
  })
  const quad = useRef<Mesh>(null)
  const goals = useMemo(() => [new Color(heroGlow), new Color(flavorGlow)], [heroGlow, flavorGlow])
  const uniforms = useMemo(
    () => ({
      uWord: { value: null },
      uMorph: { value: 0 },
      uProgress: { value: 0 },
      uFlavor: { value: new Color(HERO_FLAVORS[0].glow.core) },
      uCore: { value: new Color(HERO_FLAVORS[0].glow.core) },
      uEdge: { value: new Color('#160205') },
      uIvory: { value: new Color('#f4efe8') },
    }),
    [],
  )

  useEffect(() => {
    const uWord = (quad.current?.material as ShaderMaterial | undefined)?.uniforms.uWord
    if (!uWord) return
    let texture: CanvasTexture | null = null
    let stale = false
    const draw = () => {
      if (stale) return
      texture?.dispose()
      texture = drawWordmark(size.width, size.height, canvas.getBoundingClientRect())
      uWord.value = texture
    }
    draw()
    void document.fonts.ready.then(draw)
    return () => {
      stale = true
      texture?.dispose()
    }
  }, [size.width, size.height, canvas])

  useFrame(({ gl, scene, camera }, delta) => {
    if (quad.current) {
      const { uniforms } = quad.current.material as ShaderMaterial
      easing.dampC(uniforms.uCore.value, goals[0], 0.4, delta)
      easing.dampC(uniforms.uFlavor.value, goals[1], 0.4, delta)
      uniforms.uMorph.value = getMorph()
      uniforms.uProgress.value = rig.progress
    }
    gl.getDrawingBufferSize(glassUniforms.uResolution.value)
    glassUniforms.uScene.value = buffer.texture
    glassUniforms.uFit.value = MathUtils.lerp(
      getLayout(size.width / size.height).fit,
      getOrbitLayout(size.width, size.height).fit,
      getMorph(),
    )

    camera.layers.disable(LAYER_GLASS)
    camera.layers.enable(LAYER_BACKDROP)
    gl.setRenderTarget(buffer)
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    camera.layers.enable(LAYER_GLASS)
    camera.layers.disable(LAYER_BACKDROP)
  })

  return (
    <mesh ref={quad} layers={LAYER_BACKDROP} frustumCulled={false} renderOrder={-100}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  )
}

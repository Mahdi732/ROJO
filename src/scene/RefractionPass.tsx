import { useFBO } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, Color, HalfFloatType, type Mesh, type ShaderMaterial } from 'three'
import { HERO_FLAVORS } from '../config/flavors'
import { getLayout } from './composition'
import { glassUniforms, LAYER_BACKDROP, LAYER_GLASS } from './rig'

/** Redraws the HTML wordmark, at its measured position, as an alpha mask. */
function drawWordmark(width: number, height: number, origin: DOMRect) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.max(1, Math.round((1024 * height) / width))
  const context = canvas.getContext('2d')
  const word = document.querySelector<HTMLElement>('[data-wordmark]')
  const baseline = word?.querySelector('[data-baseline]')
  if (!context || !word || !baseline) return null

  const ratio = canvas.width / width
  const box = word.getBoundingClientRect()
  const style = getComputedStyle(word)
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  // Not every browser can pick the expanded width, so stretch to the real box.
  if ('fontStretch' in context) context.fontStretch = 'expanded'
  context.fillStyle = '#fff'
  context.translate(box.left - origin.left, baseline.getBoundingClientRect().bottom - origin.top)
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

/** Mirrors `.hero__backdrop`, rebalanced because ACES later shifts both the reds and the ivory. */
const fragmentShader = /* glsl */ `
  uniform sampler2D uWord;
  uniform vec3 uCore;
  uniform vec3 uEdge;
  uniform vec3 uIvory;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - vec2(0.56, 0.54)) / vec2(0.58, 0.82));
    vec3 color = mix(uCore, uEdge, smoothstep(0.0, 1.0, d)) * 0.74;
    color = mix(color, uIvory * 1.5, texture2D(uWord, vUv).a);
    gl_FragColor = vec4(color, 1.0);
  }`

/**
 * Renders everything except glass, plus a copy of the HTML background, into
 * the buffer that all glass materials refract.
 */
export function RefractionPass({ active }: { active: number }) {
  const size = useThree((state) => state.size)
  const canvas = useThree((state) => state.gl.domElement)
  const buffer = useFBO(Math.round(size.width * 0.8), Math.round(size.height * 0.8), {
    type: HalfFloatType,
    samples: 2,
  })
  const quad = useRef<Mesh>(null)
  const goal = useMemo(() => new Color(HERO_FLAVORS[active].glow.core), [active])
  const uniforms = useMemo(
    () => ({
      uWord: { value: null },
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
      easing.dampC((quad.current.material as ShaderMaterial).uniforms.uCore.value, goal, 0.4, delta)
    }
    gl.getDrawingBufferSize(glassUniforms.uResolution.value)
    glassUniforms.uScene.value = buffer.texture
    glassUniforms.uFit.value = getLayout(size.width / size.height).fit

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

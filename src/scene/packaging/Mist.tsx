import { useFrame } from '@react-three/fiber'
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, ShaderMaterial, type Points, type Vector3 } from 'three'

const COUNT = 40

const vertexShader = /* glsl */ `
  uniform float uHeight;
  attribute vec3 aPuff; // age 0..1, size, seed
  varying vec3 vPuff;
  void main() {
    vPuff = aPuff;
    // Spent wisps are moved off screen: an invisible sprite costs as much as a visible one.
    if (aPuff.x >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = aPuff.y * (0.5 + aPuff.x) * projectionMatrix[1][1] * uHeight * 0.5 / -view.z;
  }`

const fragmentShader = /* glsl */ `
  varying vec3 vPuff;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    if (dot(p, p) > 0.25) discard;
    float body = smoothstep(0.5, 0.05, length(p));
    vec2 q = p * 5.0 + vPuff.z * 40.0 + vec2(0.0, vPuff.x * 1.5);
    float wisps = noise(q) * 0.65 + noise(q * 2.3) * 0.35;
    float alpha = body * smoothstep(0.25, 0.85, wisps) * sin(vPuff.x * 3.14159) * 0.16;
    gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * alpha, alpha);
  }`

export interface MistHandle {
  puff: (at: Vector3, size: number) => void
}

/** Brief wisps of cold air, in one draw call. */
export function Mist({ ref }: { ref: Ref<MistHandle> }) {
  const points = useRef<Points>(null)
  const { geometry, material } = useMemo(() => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('aPuff', new BufferAttribute(new Float32Array(COUNT * 3).fill(1), 3).setUsage(DynamicDrawUsage))
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uHeight: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    })
    return { geometry, material }
  }, [])

  useImperativeHandle(ref, () => {
    let next = 0
    return {
      puff: (at, size) => {
        const jitter = () => (Math.random() - 0.5) * size * 0.7
        geometry.attributes.position.setXYZ(next, at.x + jitter(), at.y + Math.random() * 0.02, at.z + jitter())
        geometry.attributes.aPuff.setXYZ(next, 0, size, Math.random())
        next = (next + 1) % COUNT
      },
    }
  }, [geometry])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useFrame(({ gl }, rawDelta) => {
    if (!points.current) return
    const delta = Math.min(rawDelta, 0.05)
    const { position, aPuff } = points.current.geometry.attributes
    let alive = false
    for (let index = 0; index < COUNT; index++) {
      const age = aPuff.getX(index)
      if (age >= 1) continue
      alive = true
      aPuff.setX(index, Math.min(1, age + delta / 1.7))
      position.setY(index, position.getY(index) + delta * 0.055)
    }
    points.current.visible = alive
    if (!alive) return
    position.needsUpdate = true
    aPuff.needsUpdate = true
    const { uniforms } = points.current.material as ShaderMaterial
    uniforms.uHeight.value = gl.domElement.height
  })

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />
}

import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, type Group, type Mesh, type ShaderMaterial } from 'three'
import { HERO_FLAVORS } from '../config/flavors'
import { FLOOR_Y } from './composition'
import { getMorph, heroCans, heroFrame } from './rig'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

/** Top part: contact shadow. Below it: the can's soft reflection fading into the floor. */
const fragmentShader = /* glsl */ `
  uniform vec3 uTint;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    float x = (vUv.x - 0.5) * 2.0;
    vec2 s = vec2(x * 1.25, (vUv.y - 0.84) * 9.0);
    float shadow = exp(-dot(s, s) * 2.6) * 0.62;
    float depth = clamp((0.8 - vUv.y) / 0.8, 0.0, 1.0);
    float streak = exp(-x * x * (13.0 - depth * 7.0)) * smoothstep(0.0, 0.3, depth) * smoothstep(1.0, 0.45, depth);
    float glow = streak * 0.11;
    gl_FragColor = vec4(uTint * glow, max(glow * 0.6, shadow)) * uStrength;
    #include <colorspace_fragment>
  }`

/** A blurred studio-floor reflection per can: cheaper than mirroring the scene. */
export function FloorReflection() {
  const root = useRef<Group>(null)
  const meshes = useRef<(Mesh | null)[]>([])
  const uniforms = useMemo(
    () => HERO_FLAVORS.map(({ floorTint }) => ({ uTint: { value: new Color(floorTint) }, uStrength: { value: 1 } })),
    [],
  )

  useFrame(() => {
    const presence = 1 - getMorph()
    if (!root.current) return
    root.current.visible = presence > 0.01
    root.current.position.copy(heroFrame.position)
    root.current.quaternion.copy(heroFrame.quaternion)
    root.current.scale.copy(heroFrame.scale)
    meshes.current.forEach((mesh, index) => {
      if (!mesh) return
      const { position, height: size } = heroCans[index]
      // The hero can hangs lowest and nearest, so it reflects strongest.
      const clearance = position.y - size / 2 - FLOOR_Y
      mesh.position.set(position.x - 0.35 * (size / 4.85), FLOOR_Y - 0.6, position.z - 1)
      mesh.scale.set(size * 0.82, 2.2, 1)
      const material = mesh.material as ShaderMaterial
      material.uniforms.uStrength.value = presence * Math.max(0.05, 1 - Math.max(0, clearance - 0.7) * 0.6)
    })
  })

  return (
    <group ref={root}>
      {HERO_FLAVORS.map((flavor, index) => (
    <mesh
      key={flavor.id}
      ref={(node) => {
        meshes.current[index] = node
      }}
      renderOrder={-1}
    >
      <planeGeometry />
      <shaderMaterial
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms[index]}
        transparent
        premultipliedAlpha
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
      ))}
    </group>
  )
}

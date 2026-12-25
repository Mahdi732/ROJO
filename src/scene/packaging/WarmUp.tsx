import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Mesh, MeshStandardMaterial, type Texture } from 'three'
import { BOX } from './usePackaging'

/**
 * Fetches the delivery box while the cart is open and hands its textures to
 * the GPU one frame at a time, so Checkout opens without a wait or a hitch.
 */
export function WarmUp() {
  const { scene } = useGLTF(BOX, false, false)
  const textures = useMemo(() => {
    const found = new Set<Texture>()
    scene.traverse((child) => {
      if (!(child instanceof Mesh) || !(child.material instanceof MeshStandardMaterial)) return
      for (const map of [child.material.map, child.material.normalMap]) if (map) found.add(map)
    })
    return [...found]
  }, [scene])
  const next = useRef(0)
  useFrame(({ gl }) => {
    if (next.current < textures.length) gl.initTexture(textures[next.current++])
  })
  return null
}

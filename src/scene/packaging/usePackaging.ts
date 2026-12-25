import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Mesh, MeshStandardMaterial, type Material } from 'three'

/** Fetched when the bag is first opened, then kept in memory by drei. */
export const BASKET = '/models/packaging/ROJO_Basket.glb'
export const BOX = '/models/packaging/ROJO_Delivery_Box.glb'

/** A private copy of a packaging model, with materials tuned to the dark studio. */
export function usePackaging(file: string, reflections: number) {
  const { scene, animations } = useGLTF(file, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())

  const { model, materials } = useMemo(() => {
    const model = scene.clone(true)
    const materials = new Map<Material, Material>()
    model.traverse((child) => {
      if (!(child instanceof Mesh)) return
      child.castShadow = true
      child.receiveShadow = true
      const original = child.material as Material
      let copy = materials.get(original)
      if (!copy) {
        copy = original.clone()
        if (copy instanceof MeshStandardMaterial) {
          copy.envMapIntensity = reflections
          if (copy.map) copy.map.anisotropy = anisotropy
        }
        materials.set(original, copy)
      }
      child.material = copy
    })
    return { model, materials }
  }, [scene, anisotropy, reflections])

  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  return { model, animations }
}

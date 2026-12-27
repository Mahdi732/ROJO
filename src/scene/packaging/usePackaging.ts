import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Mesh, MeshStandardMaterial, type Material } from 'three'
import { asset } from '../../config/asset'

/** Fetched when the bag is first opened, then kept in memory by drei. */
export const BASKET = asset('/models/packaging/ROJO_Basket.glb')
export const BOX = asset('/models/packaging/ROJO_Delivery_Box.glb')

/** A private copy of a packaging model, with materials tuned to the dark studio. `relief` scales the surface grain. */
export function usePackaging(file: string, reflections: number, relief = 1) {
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
          copy.normalScale.multiplyScalar(relief)
          if (copy.map) copy.map.anisotropy = anisotropy
        }
        materials.set(original, copy)
      }
      child.material = copy
    })
    return { model, materials }
  }, [scene, anisotropy, reflections, relief])

  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  return { model, animations }
}

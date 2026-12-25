import { Box3, Color, Mesh, MeshStandardMaterial, Vector3, type Material, type Object3D } from 'three'
import { applyLook, type Look } from './look'
import { LAYER_GLASS } from './rig'

/**
 * Clones a loaded can, recenters its pivot, normalizes it to 1 unit tall and
 * swaps in studio-tuned materials. The label already faces +Z, the camera.
 */
export function prepareCan(source: Object3D, water: Material, anisotropy: number, look?: Look) {
  const model = source.clone(true)
  const bounds = new Box3().setFromObject(model)
  const height = bounds.getSize(new Vector3()).y
  const center = bounds.getCenter(new Vector3())
  model.scale.multiplyScalar(1 / height)
  model.position.sub(center.multiplyScalar(1 / height))

  model.traverse((child) => {
    if (!(child instanceof Mesh)) return
    if (child.material.name.startsWith('Condensate')) {
      child.material = water
      child.layers.set(LAYER_GLASS)
      return
    }
    if (!(child.material instanceof MeshStandardMaterial)) return
    const material = child.material.clone()
    if (material.name.startsWith('Aluminium')) {
      // The export's metal is faintly olive; pull it to a neutral, brighter silver.
      const level = material.color.r
      material.color = new Color(level, level, level * 1.015).multiplyScalar(1.22)
      material.envMapIntensity = 1.5
    } else if (material.map) {
      material.map.anisotropy = anisotropy
    }
    if (look) applyLook(material, look)
    child.material = material
  })
  return model
}

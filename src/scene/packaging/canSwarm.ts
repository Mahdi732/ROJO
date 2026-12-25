import {
  BufferGeometry,
  Box3,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type Material,
  type Object3D,
  type Quaternion,
} from 'three'
import { createGlass } from '../glass'
import { prepareCan } from '../prepareCan'
import { LAYER_GLASS } from '../rig'

/** What the basket and the delivery box were molded for, in metres. */
const ENVELOPE = { diameter: 0.066, height: 0.146 }
/** Cans of all flavors together that cast a shadow. */
const SHADOWS = 64

const place = new Matrix4()
const size = new Vector3()
const matrix = new Matrix4()

/** Lets cans dissolve in and out, dithered so they still sort and cast like solids. */
function addFade(material: Material) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
        if (vFade < 0.99 && vFade <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`,
      )
  }
  material.customProgramCacheKey = () => `${key}-fade`
}

/**
 * Every can on the packaging stage, one draw call per material and flavor
 * however many there are. Call `begin`, then `put` for each can, then `commit`.
 */
export class CanSwarm {
  readonly group = new Group()
  /** Radius of a can at packaging scale. */
  readonly radius: number
  private readonly capacity: number
  /** Plain cylinders that cast the shadows: nobody can tell, and the real cans have 35k triangles. */
  private readonly shadows: InstancedMesh
  private readonly flavors: { parts: { mesh: InstancedMesh; local: Matrix4 }[]; fade: InstancedBufferAttribute; used: number }[]

  constructor(sources: Object3D[], anisotropy: number, capacity = 32, dew = true) {
    this.capacity = capacity
    const water = createGlass('low', { ior: 1.333, bend: 0, absorb: [0.7, 0.7, 0.7], roughness: 0.05, reflect: 0.9 })
    addFade(water)
    let radius = 0

    this.flavors = sources.map((source) => {
      // Centered on its own middle and one unit tall.
      const model = prepareCan(source, water, anisotropy)
      model.updateMatrixWorld(true)
      const bounds = new Box3()
      const meshes: Mesh[] = []
      model.traverse((child) => {
        if (!(child instanceof Mesh)) return
        meshes.push(child)
        if (child.material !== water) bounds.expandByObject(child)
      })
      bounds.getSize(size)
      const scale = Math.min(ENVELOPE.diameter / Math.max(size.x, size.z), ENVELOPE.height / size.y)
      radius = Math.max(radius, (Math.max(size.x, size.z) * scale) / 2)

      const fade = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage)
      const parts = meshes.filter(({ material }) => dew || material !== water).map((source) => {
        // Shares the vertex data and adds the per-can fade.
        const geometry = new BufferGeometry()
        geometry.setIndex(source.geometry.index)
        for (const [name, attribute] of Object.entries((source.geometry as BufferGeometry).attributes)) {
          geometry.setAttribute(name, attribute)
        }
        geometry.setAttribute('aFade', fade)
        const material = source.material as Material
        if (material !== water) addFade(material)
        const mesh = new InstancedMesh(geometry, material, capacity)
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        mesh.frustumCulled = false
        mesh.count = 0
        // The blurred floor only needs the label; seams, lids and dew stay out of the mirror.
        if (!(material instanceof MeshStandardMaterial && material.map)) mesh.layers.set(LAYER_GLASS)
        if (material !== water) mesh.receiveShadow = true
        this.group.add(mesh)
        return { mesh, local: new Matrix4().makeScale(scale, scale, scale).multiply(source.matrixWorld) }
      })
      return { parts, fade, used: 0 }
    })
    this.radius = radius

    // Slightly slimmer than the cans, so they do not shade themselves.
    this.shadows = new InstancedMesh(
      new CylinderGeometry(radius * 0.94, radius * 0.94, ENVELOPE.height * 0.96, 24),
      new MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      SHADOWS,
    )
    this.shadows.instanceMatrix.setUsage(DynamicDrawUsage)
    this.shadows.castShadow = true
    this.shadows.frustumCulled = false
    this.shadows.count = 0
    this.group.add(this.shadows)
  }

  begin() {
    for (const flavor of this.flavors) flavor.used = 0
    this.shadows.count = 0
  }

  put(index: number, position: Vector3, rotation: Quaternion, fade = 1) {
    const flavor = this.flavors[index]
    if (!flavor || flavor.used === this.capacity || fade <= 0) return
    place.makeRotationFromQuaternion(rotation).setPosition(position)
    for (const { mesh, local } of flavor.parts) mesh.setMatrixAt(flavor.used, matrix.multiplyMatrices(place, local))
    flavor.fade.setX(flavor.used, fade)
    flavor.used++
    if (fade > 0.5 && this.shadows.count < SHADOWS) this.shadows.setMatrixAt(this.shadows.count++, place)
  }

  commit() {
    this.shadows.instanceMatrix.needsUpdate = true
    for (const { parts, fade, used } of this.flavors) {
      fade.needsUpdate = true
      for (const { mesh } of parts) {
        mesh.count = used
        mesh.visible = used > 0
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }

  dispose() {
    this.shadows.geometry.dispose()
    ;(this.shadows.material as Material).dispose()
    this.shadows.dispose()
    for (const { parts } of this.flavors) {
      for (const { mesh } of parts) {
        mesh.geometry.dispose()
        ;(mesh.material as Material).dispose()
        mesh.dispose()
      }
    }
  }
}

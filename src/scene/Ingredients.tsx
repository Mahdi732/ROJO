import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  Box3,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
  type Object3D,
} from 'three'
import { getExploreLayout, LEADERS, type Arrangement, type Item } from './arrangements'
import type { Quality } from './quality'
import { toQuaternion, tumble } from './tumble'

/** Matches material names inside the ingredient files. */
const THIN = /lamina|blade|evergreen|velvet/
const MANGO = /^Kent/
const FRUIT = /epidermis|pruine|testa|Juice|flesh/
const DEW = /^Dew/
const ICE = /^Glacier/
const BUBBLES = /^Entrained air/
/** Dark fruit that needs a rim of light to stand off the oxblood. */
const WARM_RIM = /testa|pericarp|Cranberry/
const COOL_RIM = /^(Blackcurrant|Blueberry)/
/** A loose, dried petal in the hibiscus file that would float on its own. */
const STRAY = /desiccated/

/** Adds light along the silhouette, plus sparkle where the surface is uneven. */
function addRim(material: MeshPhysicalMaterial | MeshStandardMaterial, color: string, strength: number, sparkle = 0) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
      float rimEdge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      float rimFlaw = length(normal - nonPerturbedNormal);
      totalEmissiveRadiance += vec3(${color}) * (${strength.toFixed(3)} * pow(rimEdge, 3.0) + ${sparkle.toFixed(3)} * smoothstep(0.2, 0.9, rimFlaw));`,
    )
  }
  material.customProgramCacheKey = () => `rojo-rim-${color}-${strength}-${sparkle}`
}

/** Crystal-clear and cool white, whatever the room behind it looks like. */
function finishIce(material: MeshPhysicalMaterial, scale: number, quality: Quality) {
  material.color.set('#f4f9ff')
  material.metalness = 0
  material.metalnessMap = null
  material.roughness = 0.05
  material.roughnessMap = null
  material.clearcoat = 1
  material.clearcoatRoughness = 0.03
  material.ior = 1.33
  material.envMapIntensity = 3.2
  material.transmission = 0.62
  material.attenuationColor.set('#eef6ff')
  // glTF gives distances in the file's own scale, but this one is read in world units.
  material.attenuationDistance = 40 * scale
  if (quality === 'high') material.side = DoubleSide
  addRim(material, '0.86, 0.94, 1.0', 0.6, 0.9)
}

function finish(source: Material, scale: number, quality: Quality) {
  if (!(source instanceof MeshStandardMaterial)) return source
  const material = source.clone()
  const { name } = material
  material.envMapIntensity = 1.15
  if (THIN.test(name)) material.side = DoubleSide
  if (WARM_RIM.test(name)) {
    material.envMapIntensity = 1.6
    addRim(material, '1.0, 0.42, 0.3', 0.5)
  }
  if (COOL_RIM.test(name)) {
    material.envMapIntensity = 1.7
    addRim(material, '0.7, 0.84, 1.0', 0.32)
  }
  if (!(material instanceof MeshPhysicalMaterial)) return material

  if (ICE.test(name)) {
    finishIce(material, scale, quality)
    return material
  }
  if (DEW.test(name)) {
    material.envMapIntensity = 3
    return material
  }
  // Solid from here on: transmissive ice can only refract what is not transmissive itself.
  material.transmission = 0
  if (BUBBLES.test(name)) {
    material.color.set('#f8fcff')
    material.roughness = 0.35
    material.emissive.set('#e6f2ff')
    material.emissiveIntensity = 0.4
  }
  if (FRUIT.test(name)) {
    material.clearcoat = Math.max(material.clearcoat, 0.4)
    material.clearcoatRoughness = 0.14
  }
  if (MANGO.test(name)) {
    material.roughness *= 0.72
    material.clearcoat = 0.45
    material.clearcoatRoughness = 0.12
  }
  return material
}

/** Centers a copy of the model, makes its longest side `size` and polishes its materials. */
function prepare(source: Object3D, { size, lying }: Item, quality: Quality) {
  const model = source.clone(true)
  const strays: Object3D[] = []
  model.traverse((child) => {
    if (child instanceof Mesh && STRAY.test(child.material.name)) strays.push(child)
  })
  strays.forEach((child) => child.removeFromParent())

  const bounds = new Box3().setFromObject(model)
  const extent = bounds.getSize(new Vector3())
  const scale = size / Math.max(extent.x, extent.y, extent.z)
  model.position.sub(bounds.getCenter(new Vector3()))

  const finished = new Map<Material, Material>()
  model.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const original = child.material as Material
    if (!finished.has(original)) finished.set(original, finish(original, scale, quality))
    child.material = finished.get(original)
  })

  const pivot = new Group()
  pivot.add(model)
  pivot.scale.setScalar(scale)
  if (lying) pivot.rotation.x = Math.PI / 2
  return { pivot, materials: [...finished.values()] }
}

function Ingredient({ item, quality }: { item: Item; quality: Quality }) {
  const { scene } = useGLTF(item.file, false, false)
  const { pivot, materials } = useMemo(() => prepare(scene, item, quality), [scene, item, quality])
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])

  const [tilt, yaw, roll] = item.turn ?? [0, 0, 0]
  return (
    <group position={item.at} rotation={[tilt, yaw, roll, 'ZXY']}>
      <primitive object={pivot} />
    </group>
  )
}

const dot = new Vector3()
const knocked = new Quaternion()

interface Props {
  arrangement: Arrangement
  quality: Quality
  still: boolean
  closing: boolean
  /** The SVG whose children, in callout order, are the leader lines. */
  leaders: RefObject<SVGSVGElement | null>
}

/** Four floating groups that drift out from behind the can, with their leader lines in tow. */
export function Ingredients({ arrangement, quality, still, closing, leaders }: Props) {
  const { width, height } = useThree((state) => state.size)
  const groups = useRef<(Group | null)[]>([])
  const reach = useRef(0)
  const { unit } = useMemo(() => getExploreLayout(width, height), [width, height])

  useEffect(() => {
    const svg = leaders.current
    return () => {
      svg?.removeAttribute('data-ready')
    }
  }, [leaders])

  useFrame(({ clock, camera }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    reach.current = still
      ? 1
      : MathUtils.clamp(reach.current + (closing ? -delta * 3.4 : delta * 0.72), 0, 1)
    const time = still ? 0 : clock.elapsedTime

    groups.current.forEach((group, index) => {
      if (!group) return
      const [x, y, z] = arrangement.clusters[index].at
      const arrived = MathUtils.clamp(reach.current * 1.36 - index * 0.12, 0, 1)
      const out = 1 - (1 - arrived) ** 4
      const phase = time * 0.62 + index * 1.7
      group.position.set(
        MathUtils.lerp(x * 0.2, x, out),
        MathUtils.lerp(y * 0.35, y, out) + Math.sin(phase) * 0.06,
        MathUtils.lerp(-2.6, z, out),
      )
      group.scale.setScalar(MathUtils.lerp(0.35, 1, out))
      group.rotation.set(
        Math.sin(phase * 0.8) * 0.05,
        Math.sin(phase * 0.55) * 0.12 - (1 - out) * 1.1,
        Math.cos(phase * 0.7) * 0.035,
      )
      // On top of the idle float: wherever the can has knocked it.
      const { offset, turn } = tumble.bodies[index]
      group.position.add(offset)
      group.quaternion.premultiply(toQuaternion(turn, knocked))

      // The line stays pinned to its label and follows the ingredient at the other end.
      const line = leaders.current?.children[index]
      if (!line || !group.parent) return
      const [from, elbow, level] = LEADERS[index]
      const [dotX, dotY] = arrangement.clusters[index].dot
      dot.set(dotX, dotY + Math.sin(phase) * 0.06, 0).add(offset).applyMatrix4(group.parent.matrixWorld).project(camera)
      const px = (value: number) => width / 2 + value * unit
      const py = height / 2 - level * unit
      const endX = ((dot.x + 1) / 2) * width
      const endY = ((1 - dot.y) / 2) * height
      line.children[0].setAttribute('points', `${px(from)},${py} ${px(elbow)},${py} ${endX.toFixed(1)},${endY.toFixed(1)}`)
      line.children[1].setAttribute('transform', `translate(${endX.toFixed(1)} ${endY.toFixed(1)})`)
    })

    leaders.current?.setAttribute('data-ready', String(!closing && reach.current > 0.7 && tumble.settled))
  })

  return arrangement.clusters.map((cluster, index) => (
    <group
      key={index}
      ref={(node) => {
        groups.current[index] = node
      }}
    >
      {cluster.items.map((item, itemIndex) => (
        <Ingredient key={itemIndex} item={item} quality={quality} />
      ))}
    </group>
  ))
}

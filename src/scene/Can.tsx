import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Color, Euler, MathUtils, Quaternion, Vector3, type Group } from 'three'
import { ARC_ORDER, FLAVORS, HERO_FLAVORS } from '../config/flavors'
import { getLayout, samplePose } from './composition'
import { createGlass } from './glass'
import { createLook } from './look'
import { CAN_HEIGHT, getOrbitLayout, getSlot, orbit } from './orbit'
import { prepareCan } from './prepareCan'
import type { Quality } from './quality'
import { getMorph, heroCans, heroFrame, rig } from './rig'

const HERO_COUNT = HERO_FLAVORS.length
const euler = new Euler()
const from = { position: new Vector3(), rotation: new Quaternion(), scale: 1 }
const to = { position: new Vector3(), rotation: new Quaternion(), scale: 1 }
const pose: number[] = []
const WHITE = new Color(1, 1, 1)
const graded = new Color()

interface Props {
  /** Index into FLAVORS. */
  index: number
  quality: Quality
  still: boolean
}

/** One can, blended between its hero pose and its carousel slot by stage progress. */
export function Can({ index, quality, still }: Props) {
  const source = useGLTF(FLAVORS[index].model, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const { width, height } = useThree((state) => state.size)
  const hero = getLayout(width / height)
  const orbital = getOrbitLayout(width, height)
  const group = useRef<Group>(null)
  const slotIndex = ARC_ORDER.indexOf(index)
  const inHero = index < HERO_COUNT

  const { model, look } = useMemo(() => {
    const look = createLook()
    const water = createGlass(quality, {
      ior: 1.333,
      bend: 0.03,
      absorb: [0, 0, 0],
      roughness: 0.05,
      shade: look.uShade,
    })
    return { model: prepareCan(source.scene, water, anisotropy, look), look }
  }, [source, quality, anisotropy])

  // The render loop animates the grade that belongs to the current materials.
  const grade = useRef(look)
  useLayoutEffect(() => {
    grade.current = look
  }, [look])

  useFrame(({ clock }) => {
    if (!group.current) return
    const morph = getMorph()
    const time = still ? 0 : clock.elapsedTime
    const slot = getSlot(slotIndex)

    // Carousel pose: hovering just above its plinth.
    const size = CAN_HEIGHT * slot.scale
    const float = time * 0.75 + slotIndex * 1.9
    to.position
      .set(slot.x, slot.y + size / 2 + 0.1 + Math.sin(float) * 0.04, slot.z)
      .multiplyScalar(orbital.fit)
    to.position.y += orbital.y
    to.rotation.setFromEuler(
      euler.set(
        0.13 + Math.sin(float * 0.8) * 0.008,
        slot.yaw + Math.sin(float * 0.6) * 0.025 + (orbit.target - orbit.turn) * 0.3,
        slot.roll + Math.cos(float * 0.7) * 0.007,
        'ZXY',
      ),
    )
    to.scale = size * orbital.fit

    if (inHero) {
      const t = samplePose(index - rig.turn, pose)
      const [x, y, z, pitch, yaw, roll, tall] = pose
      const phase = time * 0.7 + index * 2.1
      from.position.set(x * hero.spread, y + Math.sin(phase) * 0.07, z)
      heroCans[index].position.copy(from.position)
      heroCans[index].height = tall
      from.position.applyMatrix4(heroFrame.matrix)
      from.rotation
        .setFromEuler(
          euler.set(
            pitch + Math.sin(phase * 0.8) * 0.012 - rig.drag.current.y * 0.1,
            // One full turn per step: whole positions always land face-forward.
            yaw + (still ? 0 : t * Math.PI * 2) + Math.sin(phase * 0.6) * 0.03 + rig.drag.current.x * 0.7,
            roll + Math.cos(phase * 0.7) * 0.012,
            'ZXY',
          ),
        )
        .premultiply(heroFrame.quaternion)
      from.scale = tall * hero.fit
    } else {
      // Special editions wait unlit in the wings and glide in along the arc.
      const wing = slot.x < 0 ? -1 : 1
      from.position.set(wing * 17, orbital.y + 2.2, -9)
      from.rotation.copy(to.rotation)
      from.scale = to.scale
    }

    group.current.visible = inHero || morph > 0.02
    group.current.position.lerpVectors(from.position, to.position, morph)
    group.current.quaternion.slerpQuaternions(from.rotation, to.rotation, morph)
    group.current.scale.setScalar(MathUtils.lerp(from.scale, to.scale, morph))

    // Light falls off away from the active slot: cooler first, then into crimson dark.
    const { uShade, uRim, uBlur, uSilver } = grade.current
    const far = MathUtils.clamp(slot.distance - 1, 0, 1)
    const near = Math.min(slot.distance, 1)
    graded
      .setRGB(
        MathUtils.lerp(1 - near * 0.05, 1.12, far),
        MathUtils.lerp(1, 0.9, far),
        MathUtils.lerp(1 + near * 0.05, 0.92, far),
      )
      .multiplyScalar(slot.light * (inHero ? 1 : morph * morph))
    uShade.value.lerpColors(WHITE, graded, inHero ? morph : 1)
    uRim.value.setRGB(0.34, 0.2, 0.18).multiplyScalar(slot.rim * morph)
    uBlur.value = slot.blur * morph
    uSilver.value = morph * 0.85
  })

  return (
    <group ref={group}>
      <primitive object={model} />
    </group>
  )
}

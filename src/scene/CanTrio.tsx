import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { useMemo, useRef } from 'react'
import { MathUtils, type Group } from 'three'
import { HERO_FLAVORS } from '../config/flavors'
import { getLayout, samplePose } from './composition'
import { FloorReflection } from './FloorReflection'
import { createGlass } from './glass'
import { prepareCan } from './prepareCan'
import type { Quality } from './quality'
import { rig } from './rig'

const MODELS = HERO_FLAVORS.map((flavor) => flavor.model)
useGLTF.preload(MODELS, false, false)

const COUNT = HERO_FLAVORS.length
const pose: number[] = []

interface Props {
  active: number
  quality: Quality
  still: boolean
}

export function CanTrio({ active, quality, still }: Props) {
  const sources = useGLTF(MODELS, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const aspect = useThree((state) => state.size.width / state.size.height)
  const { spread } = getLayout(aspect)

  const cans = useMemo(() => {
    const water = createGlass(quality, { ior: 1.333, bend: 0.03, absorb: [0, 0, 0], roughness: 0.05 })
    return sources.map((gltf) => prepareCan(gltf.scene, water, anisotropy))
  }, [sources, quality, anisotropy])

  const groups = useRef<(Group | null)[]>([])

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    // Go to the nearest equivalent of `active`, so 03 to 01 is one step, not two.
    const goal = active + COUNT * Math.round((rig.turn - active) / COUNT)
    easing.damp(rig, 'turn', goal, still ? 0.12 : 0.42, delta)

    const time = still ? 0 : clock.elapsedTime
    groups.current.forEach((group, index) => {
      if (!group) return
      const t = samplePose(index - rig.turn, pose)
      const [x, y, z, pitch, yaw, roll, height] = pose
      const phase = time * 0.7 + index * 2.1
      group.position.set(x * spread, y + Math.sin(phase) * 0.07, z)
      group.rotation.set(
        pitch + Math.sin(phase * 0.8) * 0.012 - rig.drag.current.y * 0.1,
        // One full turn per step: whole positions always land face-forward.
        yaw + (still ? 0 : t * MathUtils.degToRad(360)) + Math.sin(phase * 0.6) * 0.03 + rig.drag.current.x * 0.7,
        roll + Math.cos(phase * 0.7) * 0.012,
        'ZXY',
      )
      group.scale.setScalar(height)
    })
  })

  return (
    <>
      {cans.map((can, index) => (
        <group
          key={HERO_FLAVORS[index].id}
          ref={(node) => {
            groups.current[index] = node
          }}
        >
          <primitive object={can} />
        </group>
      ))}
      <FloorReflection cans={groups} />
    </>
  )
}

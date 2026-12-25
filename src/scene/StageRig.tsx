import { useFrame, useThree } from '@react-three/fiber'
import { easing } from 'maath'
import { MathUtils, type PerspectiveCamera } from 'three'
import { HERO_FLAVORS } from '../config/flavors'
import { CAMERA_FOV, getLayout, VIEW_HEIGHT } from './composition'
import { orbit, ORBIT_ELEVATION, ORBIT_FOV } from './orbit'
import { getMorph, heroFrame, rig } from './rig'

const HERO_COUNT = HERO_FLAVORS.length

interface Props {
  heroIndex: number
  step: number
  still: boolean
}

/**
 * Advances every shared motion value once per frame, before anything reads
 * them: both carousels, the hero's drag tilt, and the camera move.
 */
export function StageRig({ heroIndex, step, still }: Props) {
  const aspect = useThree((state) => state.size.width / state.size.height)
  const { fit, y } = getLayout(aspect)

  useFrame(({ camera }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    const morph = getMorph()

    // Go to the nearest equivalent of the flavor, so 03 to 01 is one step, not two.
    const goal = heroIndex + HERO_COUNT * Math.round((rig.turn - heroIndex) / HERO_COUNT)
    easing.damp(rig, 'turn', goal, still ? 0.12 : 0.42, delta)
    if (!orbit.held) orbit.target = step
    easing.damp(orbit, 'turn', orbit.target, still ? 0.08 : orbit.held ? 0.1 : 0.4, delta)

    const { current, target, held } = rig.drag
    easing.damp2(current, target, held ? 0.12 : 0.55, delta)
    heroFrame.position.set(0, y, 0)
    heroFrame.rotation.set(-current.y * 0.09, current.x * 0.2, 0)
    heroFrame.scale.setScalar(fit)
    heroFrame.updateMatrix()

    // Both shots frame 10 units at the origin, so the lens and height can blend freely.
    const lens = camera as PerspectiveCamera
    lens.fov = MathUtils.lerp(CAMERA_FOV, ORBIT_FOV, morph)
    const distance = VIEW_HEIGHT / 2 / Math.tan((lens.fov * Math.PI) / 360)
    const elevation = ORBIT_ELEVATION * morph
    lens.position.set(0, distance * Math.sin(elevation), distance * Math.cos(elevation))
    lens.lookAt(0, 0, 0)
    lens.updateProjectionMatrix()
  })

  return null
}

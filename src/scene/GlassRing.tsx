import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Euler, MathUtils, Quaternion, Vector3, type Group } from 'three'
import { getLayout, RING } from './composition'
import { createGlass, type RingUniforms } from './glass'
import { DIP, footprints, getOrbitLayout, ORBIT_RADIUS, PLINTH_DEPTH, TRACK_TUBE } from './orbit'
import type { Quality } from './quality'
import { getMorph, heroFrame, LAYER_GLASS } from './rig'

/** x, y, z, radius */
const DROPLETS = [
  [-1.33, 1.72, 0.6, 0.118],
  [1.52, 2.42, -0.6, 0.108],
  [1.3, -2.75, 1.4, 0.112],
  [-3.55, -0.38, -0.4, 0.06],
  [1.6, -1.28, 2.2, 0.055],
  [3.5, -1.75, 0.8, 0.075],
] as const

const euler = new Euler()
const tilt = new Quaternion()
const LEVEL = new Quaternion()
const start = new Vector3()
const end = new Vector3()

/**
 * The hero's floating glass ring and the carousel's orbital track are one
 * object: moving on to Flavors widens it, thins it and lays it flat under the plinths.
 */
export function GlassRing({ quality, still }: { quality: Quality; still: boolean }) {
  const { width, height } = useThree((state) => state.size)
  const hero = getLayout(width / height)
  const orbital = getOrbitLayout(width, height)
  const ring = useRef<Group>(null)
  const droplets = useRef<Group>(null)

  const initial = useMemo(
    (): RingUniforms => ({
      uRadius: { value: RING.radius },
      uTube: { value: RING.tube },
      uDip: { value: 0 },
      uGaps: { value: footprints },
      uGapScale: { value: 0 },
      uPale: { value: 0 },
    }),
    [],
  )
  // Uniform objects are created once; the render loop writes through this ref.
  const shape = useRef(initial)
  const materials = useMemo(
    () => ({
      ring: createGlass(quality, { ior: 1.47, bend: 0.13, absorb: [0.03, 0.15, 0.13], ring: initial }),
      droplet: createGlass(quality, { ior: 1.333, bend: 0.11, absorb: [0, 0.04, 0.03] }),
    }),
    [quality, initial],
  )

  useFrame(({ clock }) => {
    const morph = getMorph()
    const time = still ? 0 : clock.elapsedTime

    if (ring.current) {
      tilt
        .setFromEuler(
          euler.set(
            RING.tilt + Math.sin(time * 0.35) * 0.018,
            0,
            RING.roll + Math.cos(time * 0.28) * 0.014,
            'ZXY',
          ),
        )
        .premultiply(heroFrame.quaternion)
      ring.current.quaternion.slerpQuaternions(tilt, LEVEL, morph)

      start.set(...RING.position).applyMatrix4(heroFrame.matrix)
      end.set(0, orbital.y - (PLINTH_DEPTH / 2) * orbital.fit, -ORBIT_RADIUS * orbital.fit)
      ring.current.position.lerpVectors(start, end, morph)
      // Swing low mid-way so the glass passes beneath the cans, never through them.
      ring.current.position.y -= Math.sin(morph * Math.PI) * 1.4

      const size = hero.fit * hero.spread
      const { uRadius, uTube, uDip, uGapScale, uPale } = shape.current
      uRadius.value = MathUtils.lerp(RING.radius * size, ORBIT_RADIUS * orbital.fit, morph)
      uTube.value = MathUtils.lerp(RING.tube * size, TRACK_TUBE * orbital.fit, morph)
      uPale.value = MathUtils.smoothstep(morph, 0.45, 1)
      uDip.value = DIP.depth * orbital.fit * morph
      uGapScale.value = 0.96 * orbital.fit * MathUtils.smoothstep(morph, 0.8, 1)
    }

    if (droplets.current) {
      const presence = 1 - MathUtils.smoothstep(morph, 0, 0.6)
      droplets.current.visible = presence > 0.01
      droplets.current.position.copy(heroFrame.position)
      droplets.current.position.y += morph * 2.5
      droplets.current.quaternion.copy(heroFrame.quaternion)
      droplets.current.scale.copy(heroFrame.scale)
      droplets.current.children.forEach((droplet, index) => {
        const [, y, , radius] = DROPLETS[index]
        droplet.position.y = y + Math.sin(time * 0.9 + index * 1.7) * 0.09
        droplet.scale.set(radius, radius * 1.06, radius).multiplyScalar(presence)
      })
    }
  })

  return (
    <>
      <group ref={ring}>
        <mesh material={materials.ring} rotation-x={Math.PI / 2} layers={LAYER_GLASS} frustumCulled={false}>
          <torusGeometry args={[RING.radius, RING.tube, 40, 300]} />
        </mesh>
      </group>
      <group ref={droplets}>
        {DROPLETS.map(([x, y, z]) => (
          <mesh key={`${x}`} position={[x * hero.spread, y, z]} layers={LAYER_GLASS} material={materials.droplet}>
            <sphereGeometry args={[1, 32, 24]} />
          </mesh>
        ))}
      </group>
    </>
  )
}

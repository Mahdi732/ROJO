import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { Group } from 'three'
import { getLayout, RING } from './composition'
import { createGlass } from './glass'
import type { Quality } from './quality'
import { LAYER_GLASS } from './rig'

/** x, y, z, radius */
const DROPLETS = [
  [-1.33, 1.72, 0.6, 0.118],
  [1.52, 2.42, -0.6, 0.108],
  [1.3, -2.75, 1.4, 0.112],
  [-3.55, -0.38, -0.4, 0.06],
  [1.6, -1.28, 2.2, 0.055],
  [3.5, -1.75, 0.8, 0.075],
] as const

export function GlassAccents({ quality, still }: { quality: Quality; still: boolean }) {
  const aspect = useThree((state) => state.size.width / state.size.height)
  const { spread } = getLayout(aspect)
  const ring = useRef<Group>(null)
  const droplets = useRef<Group>(null)

  const materials = useMemo(
    () => ({
      ring: createGlass(quality, { ior: 1.47, bend: 0.13, absorb: [0.03, 0.15, 0.13] }),
      droplet: createGlass(quality, { ior: 1.333, bend: 0.11, absorb: [0, 0.04, 0.03] }),
    }),
    [quality],
  )

  useFrame(({ clock }) => {
    const time = still ? 0 : clock.elapsedTime
    ring.current?.rotation.set(
      RING.tilt + Math.sin(time * 0.35) * 0.018,
      0,
      RING.roll + Math.cos(time * 0.28) * 0.014,
      'ZXY',
    )
    droplets.current?.children.forEach((droplet, index) => {
      droplet.position.y = DROPLETS[index][1] + Math.sin(time * 0.9 + index * 1.7) * 0.09
    })
  })

  return (
    <>
      <group ref={ring} position={RING.position} scale={spread}>
        <mesh rotation-x={Math.PI / 2} layers={LAYER_GLASS} material={materials.ring}>
          <torusGeometry args={[RING.radius, RING.tube, 40, 260]} />
        </mesh>
      </group>
      <group ref={droplets}>
        {DROPLETS.map(([x, y, z, radius]) => (
          <mesh
            key={`${x}`}
            position={[x * spread, y, z]}
            scale={[radius, radius * 1.06, radius]}
            layers={LAYER_GLASS}
            material={materials.droplet}
          >
            <sphereGeometry args={[1, 32, 24]} />
          </mesh>
        ))}
      </group>
    </>
  )
}

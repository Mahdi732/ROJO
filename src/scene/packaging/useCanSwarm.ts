import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { FLAVORS } from '../../config/flavors'
import { CanSwarm } from './canSwarm'

const MODELS = FLAVORS.map((flavor) => flavor.model)

/** `capacity` is the most cans of one flavor shown at once. Without `dew` they stay dry, for cans too small to show droplets. */
export function useCanSwarm(capacity?: number, dew?: boolean) {
  const sources = useGLTF(MODELS, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const swarm = useMemo(() => new CanSwarm(sources.map(({ scene }) => scene), anisotropy, capacity, dew), [sources, anisotropy, capacity, dew])
  useEffect(() => () => swarm.dispose(), [swarm])
  return swarm
}

import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { FLAVORS } from '../../config/flavors'
import { CanSwarm } from './canSwarm'

const MODELS = FLAVORS.map((flavor) => flavor.model)

export function useCanSwarm() {
  const sources = useGLTF(MODELS, false, false)
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const swarm = useMemo(() => new CanSwarm(sources.map(({ scene }) => scene), anisotropy), [sources, anisotropy])
  useEffect(() => () => swarm.dispose(), [swarm])
  return swarm
}

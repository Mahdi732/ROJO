import { rig } from '../scene/rig'

type Listener = (progress: number) => void
const listeners = new Set<Listener>()

export const getStageProgress = () => rig.progress

/** Moves the 3D stage between the hero (0) and the carousel (1); the interface follows. */
export function setStageProgress(progress: number) {
  rig.progress = progress
  listeners.forEach((listener) => listener(progress))
}

export function onStageProgress(listener: Listener) {
  listeners.add(listener)
  listener(rig.progress)
  return () => {
    listeners.delete(listener)
  }
}

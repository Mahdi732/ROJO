import { useProgress } from '@react-three/drei'
import { setLoadProgress } from '../preloader'

/** The scripts are here by now; the models are the rest of the way. */
const START = 0.25

setLoadProgress(START)
useProgress.subscribe(({ progress }) => setLoadProgress(START + (1 - START) * (progress / 100)))

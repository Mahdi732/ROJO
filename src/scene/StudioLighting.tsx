import { Environment, Lightformer } from '@react-three/drei'

/** Procedural photo studio: white softboxes shape the metal, crimson fills the shadows. */
export function StudioLighting() {
  return (
    <>
      <directionalLight position={[-4, 6, 9]} intensity={1.5} />
      <directionalLight position={[7, 5, -5]} intensity={3.2} />
      <directionalLight position={[-8, 1, -4]} intensity={1.1} color="#ff3a30" />

      <Environment resolution={512} frames={1}>
        {/* Overhead panels, split so the lids show crisp light and dark bands */}
        <Lightformer form="rect" intensity={4.5} position={[-2.5, 8, -5]} scale={[5, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={2.2} position={[4, 8, -3]} scale={[2, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.6} position={[0, 9, 4]} scale={[8, 2, 1]} target={[0, 0, 0]} />
        {/* Tall strips: the long vertical highlights along the can bodies */}
        <Lightformer form="rect" intensity={7} position={[-7, 1.5, 2.5]} scale={[1.1, 10, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={7} position={[7, 2, 1.5]} scale={[1, 10, 1]} target={[0, 0, 0]} />
        {/* Broad front fill keeps the labels readable */}
        <Lightformer form="rect" intensity={0.95} position={[-1, 3, 10]} scale={[12, 7, 1]} target={[0, 0, 0]} />
        {/* Crimson set walls and floor */}
        <Lightformer form="rect" intensity={0.9} color="#c0101c" position={[0, 0, -10]} scale={[18, 10, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.7} color="#a80c16" position={[0, -7, 2]} scale={[14, 14, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.1} color="#d5121f" position={[9, -1, 6]} scale={[3, 8, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  )
}

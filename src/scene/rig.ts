import { Vector2, type Texture } from 'three'

/** Glass is drawn on its own layer so the refraction pass can leave it out. */
export const LAYER_GLASS = 1
/** The stand-in for the HTML background, visible to the refraction pass only. */
export const LAYER_BACKDROP = 2

/**
 * Per-frame state shared between pointer handlers and the render loop.
 * Kept outside React on purpose: it changes every frame and must not re-render.
 */
export const rig = {
  /** Continuous carousel position; whole numbers put that can in the hero slot. */
  turn: 0,
  /** Pointer drag, -1..1 on each axis. `target` is where `current` eases to. */
  drag: { current: new Vector2(), target: new Vector2(), held: false },
}

/** Uniforms shared by every glass material. */
export const glassUniforms = {
  uScene: { value: null as Texture | null },
  uResolution: { value: new Vector2(1, 1) },
  /** Layout scale, so refraction shrinks with the glass on narrow screens. */
  uFit: { value: 1 },
}

import { MathUtils, Object3D, Vector2, Vector3, type Texture } from 'three'

/** Glass is drawn on its own layer so the refraction pass can leave it out. */
export const LAYER_GLASS = 1
/** The stand-in for the HTML background, visible to the refraction pass only. */
export const LAYER_BACKDROP = 2

/**
 * Per-frame state shared between scroll, pointer handlers and the render loop.
 * Kept outside React on purpose: it changes every frame and must not re-render.
 */
export const rig = {
  /** Scroll position of the stage: 0 is the hero at rest, 1 is Flavors at rest. */
  progress: 0,
  /** Hero trio position; whole numbers put that can in the hero slot. */
  turn: 0,
  /** Pointer drag, -1..1 on each axis. `target` is where `current` eases to. */
  drag: { current: new Vector2(), target: new Vector2(), held: false },
}

/** The hero wordmark lifts by this share of the viewport and fades this fast. */
export const WORD_LIFT = 0.2
export const WORD_FADE = 1.9

/** Eased scroll progress. Everything in 3D morphs on this one curve. */
export const getMorph = () => MathUtils.smootherstep(rig.progress, 0, 1)

/** Fit, offset and drag tilt of the hero composition, refreshed once per frame. */
export const heroFrame = new Object3D()

/** Hero poses before `heroFrame` applies: x, y, z, can height. */
export const heroCans = [0, 1, 2].map(() => ({ position: new Vector3(), height: 1 }))

/** Uniforms shared by every glass material. */
export const glassUniforms = {
  uScene: { value: null as Texture | null },
  uResolution: { value: new Vector2(1, 1) },
  /** Layout scale, so refraction shrinks with the glass on narrow screens. */
  uFit: { value: 1 },
}

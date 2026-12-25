/**
 * Where everything sits. The camera sees 10 world units of height at z = 0,
 * so positions here can be read straight off docs/hero-ref.png.
 */
export const CAMERA_FOV = 28
export const VIEW_HEIGHT = 10
export const CAMERA_Z = VIEW_HEIGHT / 2 / Math.tan((CAMERA_FOV * Math.PI) / 360)
export const FLOOR_Y = -4.15

/** x, y, z, pitch toward camera, yaw, roll, can height */
type Pose = readonly [number, number, number, number, number, number, number]

/** Slot 0 is the hero, 1 is left mid-back, 2 is upper-right back. */
const SLOTS: readonly Pose[] = [
  [0.1, -0.72, 1.6, 0.46, 0.02, -0.28, 4.85],
  [-2.55, 0.28, -1.2, 0.3, 0.14, 0.26, 4.1],
  [2.75, 1.36, -2.4, 0.28, -0.1, -0.14, 3.55],
]

export const RING = { radius: 4.72, tube: 0.155, position: [0, -0.12, 0], tilt: 0.38, roll: 0.13 } as const

/**
 * Pose at any carousel position, on a closed Catmull-Rom curve through the
 * slots. All cans share one parameter, so they orbit without ever colliding.
 */
export function samplePose(position: number, out: number[]) {
  const wrapped = ((position % 3) + 3) % 3
  const index = Math.floor(wrapped)
  const t = wrapped - index
  const a = SLOTS[(index + 2) % 3]
  const b = SLOTS[index % 3]
  const c = SLOTS[(index + 1) % 3]
  const d = SLOTS[(index + 2) % 3]
  for (let i = 0; i < 7; i++) {
    out[i] =
      0.5 *
      (2 * b[i] +
        (c[i] - a[i]) * t +
        (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t +
        (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t)
  }
  return t
}

/** Fits the trio to the viewport: untouched on desktop, tighter on tall screens. */
export function getLayout(aspect: number) {
  const portrait = Math.min(1, Math.max(0, (1.25 - aspect) / 0.6))
  const spread = 1 - portrait * 0.24
  const width = RING.radius * 2.12 * spread
  const fit = Math.min(1, (VIEW_HEIGHT * aspect * (1 + portrait * 0.24)) / width)
  return { spread, fit, y: portrait * 0.35 }
}

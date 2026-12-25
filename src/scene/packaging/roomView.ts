import { MathUtils } from 'three'

const MAX_YAW = 0.55
const TILT = [-0.22, 0.4] as const

/** How far the visitor has walked around the order room. Read by the camera every frame, so kept outside React. */
export const roomView = {
  yaw: 0,
  tilt: 0,
  /** Drag distance in stage heights. */
  look(dx: number, dy: number) {
    this.yaw = MathUtils.clamp(this.yaw - dx * 1.3, -MAX_YAW, MAX_YAW)
    this.tilt = MathUtils.clamp(this.tilt + dy * 0.9, TILT[0], TILT[1])
  },
  reset() {
    this.yaw = 0
    this.tilt = 0
  },
}

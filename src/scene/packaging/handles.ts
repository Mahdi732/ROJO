import { MathUtils, type Object3D } from 'three'

const MAX_LIFT = 0.3

/** The two loose carry handles, folded down on the rim. A jolt makes them hop and clack back. */
export class Handles {
  private readonly parts: { pivot: Object3D | undefined; way: number; lift: number; speed: number }[]

  constructor(basket: Object3D) {
    this.parts = [
      { pivot: basket.getObjectByName('Handle_Front'), way: -1, lift: 0, speed: 0 },
      { pivot: basket.getObjectByName('Handle_Back'), way: 1, lift: 0, speed: 0 },
    ]
  }

  /** Returns whether they are still moving. */
  advance(jolt: number, delta: number) {
    let rattling = false
    for (const part of this.parts) {
      // The rear one is a touch looser, so they never move in step.
      const push = Math.max(0, jolt - 4) * (part.way > 0 ? 3.4 : 2.6)
      part.speed += (push - 60 - part.lift * 90 - part.speed * 3) * delta
      part.speed = MathUtils.clamp(part.speed, -6, 3.2)
      part.lift += part.speed * delta
      if (part.lift <= 0) {
        part.lift = 0
        part.speed = part.speed < -0.8 ? part.speed * -0.32 : 0
      }
      part.lift = Math.min(part.lift, MAX_LIFT)
      if (part.pivot) part.pivot.rotation.x = part.way * part.lift
      rattling ||= part.lift > 0
    }
    return rattling
  }
}

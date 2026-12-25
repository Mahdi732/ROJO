import { MathUtils, Quaternion, Vector3 } from 'three'

/** Half extents of the basket's base, which must never sink into the floor. */
const BASE = [0.176, 0.106] as const
const REST_YAW = 0.36
const MAX_TILT = 0.62
const MAX_SHIFT = 0.075
const MAX_TURN = 8

/** One spring-driven value: where it is, how fast it moves, where it wants to be. */
interface Channel {
  at: number
  speed: number
  goal: number
}
const channel = (at = 0): Channel => ({ at, speed: 0, goal: at })

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const turnX = new Quaternion()
const turnY = new Quaternion()
const turnZ = new Quaternion()
const change = new Quaternion()
const from = new Vector3()

/**
 * The basket in the user's hand: turned, tipped and shaken by dragging, and
 * sprung back upright on release. Everything is stepped together with the cans.
 */
export class BasketMotion {
  readonly position = new Vector3()
  readonly rotation = new Quaternion().setFromAxisAngle(Y, REST_YAW)
  readonly velocity = new Vector3()
  readonly acceleration = new Vector3()
  /** Angular velocity, in world axes. */
  readonly spin = new Vector3()
  held = false
  moving = false

  private readonly inverse = this.rotation.clone().invert()
  private readonly lastPosition = new Vector3()
  private readonly lastRotation = new Quaternion()
  private readonly lastVelocity = new Vector3()
  private readonly yaw = channel(REST_YAW)
  /** Towards the viewer, and to the right. */
  private readonly pitch = channel()
  private readonly roll = channel()
  private readonly x = channel()
  private readonly z = channel()
  private readonly hop = channel()
  private readonly channels = [this.yaw, this.pitch, this.roll, this.x, this.z, this.hop]
  /** How far it is tipped by hand, before any shaking. */
  private tip = 0
  /** Pointer speed in stage heights per second, fading when the pointer rests. */
  private readonly pull = { x: 0, y: 0 }

  grab() {
    this.held = true
    this.moving = true
    this.tip = this.pitch.at
    this.yaw.goal = this.yaw.at
  }

  /** Pointer travel since the last call, in stage heights, over `seconds`. */
  drag(dx: number, dy: number, seconds: number) {
    if (!this.held) return
    this.yaw.goal += dx * 4
    this.tip = MathUtils.clamp(this.tip + dy * 1.9, -MAX_TILT, MAX_TILT)
    const share = 0.5
    const time = Math.max(seconds, 0.004)
    this.pull.x = MathUtils.lerp(this.pull.x, MathUtils.clamp(dx / time, -7, 7), share)
    this.pull.y = MathUtils.lerp(this.pull.y, MathUtils.clamp(dy / time, -7, 7), share)
  }

  release() {
    this.held = false
    // Coasts on a little, then stays facing the way it was turned.
    this.yaw.goal = this.yaw.at + MathUtils.clamp(this.yaw.speed * 0.12, -0.7, 0.7)
    this.tip = 0
  }

  /** Once per frame: turns the drag into goals for the springs. */
  steer(delta: number) {
    if (!this.moving) return
    const fade = Math.exp(-delta * 11)
    this.pull.x *= fade
    this.pull.y *= fade
    const x = this.held ? this.pull.x : 0
    const y = this.held ? this.pull.y : 0
    this.pitch.goal = MathUtils.clamp(this.tip + y * 0.035, -MAX_TILT, MAX_TILT)
    this.roll.goal = MathUtils.clamp(x * -0.085, -MAX_TILT * 0.7, MAX_TILT * 0.7)
    this.x.goal = MathUtils.clamp(x * 0.03, -MAX_SHIFT, MAX_SHIFT)
    this.z.goal = MathUtils.clamp(y * 0.02, -MAX_SHIFT, MAX_SHIFT)
    this.hop.goal = MathUtils.clamp((Math.abs(x) + Math.abs(y) - 2) * 0.016, 0, 0.07)

    if (this.held) return
    let energy = 0
    for (const { at, speed, goal } of this.channels) energy = Math.max(energy, Math.abs(at - goal), Math.abs(speed) * 0.1)
    if (energy > 0.0008) return
    this.moving = false
    for (const spring of this.channels) {
      spring.at = spring.goal
      spring.speed = 0
    }
    this.place()
    this.velocity.set(0, 0, 0)
    this.acceleration.set(0, 0, 0)
    this.spin.set(0, 0, 0)
  }

  step(seconds: number) {
    if (!this.moving) return
    this.lastPosition.copy(this.position)
    this.lastRotation.copy(this.rotation)
    this.lastVelocity.copy(this.velocity)
    const stiffness = this.held ? 17 : 10
    const damping = this.held ? 0.8 : 0.62
    for (const spring of this.channels) {
      const pull = (spring.goal - spring.at) * stiffness * stiffness - 2 * damping * stiffness * spring.speed
      spring.speed += pull * seconds
      if (spring === this.yaw) spring.speed = MathUtils.clamp(spring.speed, -MAX_TURN, MAX_TURN)
      spring.at += spring.speed * seconds
    }
    this.place()

    this.velocity.subVectors(this.position, this.lastPosition).divideScalar(seconds)
    this.acceleration.subVectors(this.velocity, this.lastVelocity).divideScalar(seconds).clampLength(0, 30)
    change.copy(this.lastRotation).conjugate().premultiply(this.rotation)
    this.spin.set(change.x, change.y, change.z).multiplyScalar((change.w < 0 ? -2 : 2) / seconds)
  }

  private place() {
    turnX.setFromAxisAngle(X, this.pitch.at)
    turnZ.setFromAxisAngle(Z, this.roll.at)
    turnY.setFromAxisAngle(Y, this.yaw.at)
    this.rotation.multiplyQuaternions(turnX, turnZ).multiply(turnY)
    this.inverse.copy(this.rotation).invert()
    // Tipping lifts it onto its lowest edge, so the base never dips below the floor.
    const right = from.copy(X).applyQuaternion(this.rotation).y
    const front = from.copy(Z).applyQuaternion(this.rotation).y
    const lift = Math.abs(right) * BASE[0] + Math.abs(front) * BASE[1]
    this.position.set(this.x.at, lift + Math.max(0, this.hop.at), this.z.at)
  }

  /** These four change the vector they are given. */
  toLocal(vector: Vector3) {
    return vector.sub(this.position).applyQuaternion(this.inverse)
  }

  toWorld(vector: Vector3) {
    return vector.applyQuaternion(this.rotation).add(this.position)
  }

  turn(vector: Vector3) {
    return vector.applyQuaternion(this.rotation)
  }

  unturn(vector: Vector3) {
    return vector.applyQuaternion(this.inverse)
  }

  /** Velocity of the basket's surface at a point in the world. */
  velocityAt(at: Vector3, target: Vector3) {
    return target.crossVectors(this.spin, from.subVectors(at, this.position)).add(this.velocity)
  }
}

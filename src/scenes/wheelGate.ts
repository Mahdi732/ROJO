/** Travel that counts as meaning it, in pixels. */
const THRESHOLD = 28
/** Silence that ends a gesture. */
const GAP = 140

/**
 * Turns a stream of wheel events into single steps. Trackpads keep sending
 * events for a second after the fingers lift; that tail must not skip scenes,
 * so after each step the gate stays shut until a new push is felt.
 */
export class WheelGate {
  private open = true
  private travel = 0
  private lastTime = -Infinity
  private lastSize = 0
  /** Slowly following size of recent events, which a coasting tail never exceeds. */
  private level = 0

  /** Returns 1 or -1 when this event completes a step. `blocked` events are only watched. */
  feed(delta: number, time: number, blocked: boolean): 1 | -1 | 0 {
    const size = Math.abs(delta)
    if (size === 0) return 0
    const paused = time - this.lastTime > GAP
    // A mouse wheel clicks in large equal steps; coasting always shrinks.
    const notch = size >= 100 && size === this.lastSize
    const pushed = size > 12 && size > this.level * 1.7
    if (paused || notch || pushed) this.open = true
    if (paused || Math.sign(delta) !== Math.sign(this.travel)) this.travel = 0
    this.level = paused ? size : this.level + (size - this.level) * 0.35
    this.lastTime = time
    this.lastSize = size

    if (blocked) {
      this.open = false
      this.travel = 0
      return 0
    }
    if (!this.open) return 0
    this.travel += delta
    if (Math.abs(this.travel) < THRESHOLD) return 0
    this.open = false
    this.travel = 0
    return delta > 0 ? 1 : -1
  }
}

import { useSyncExternalStore } from 'react'
import { CAN_PRICE, FLAVORS } from '../config/flavors'

/** Cans per flavor id, in the order they were first added. */
export type Cart = Readonly<Record<string, number>>

const KEY = 'rojo-cart'
const MAX_PER_FLAVOR = 99
const EMPTY: Cart = {}

/** Whatever is in storage may be stale or edited by hand: keep only what makes sense. */
function parse(stored: string | null): Cart {
  try {
    const lines: unknown = JSON.parse(stored ?? '[]')
    if (!Array.isArray(lines)) return EMPTY
    const cart: Record<string, number> = {}
    for (const line of lines) {
      if (!Array.isArray(line)) continue
      const [id, count] = line as unknown[]
      const known = FLAVORS.some((flavor) => flavor.id === id)
      if (known && Number.isInteger(count) && Number(count) > 0) cart[String(id)] = Math.min(Number(count), MAX_PER_FLAVOR)
    }
    return cart
  } catch {
    return EMPTY
  }
}

function load() {
  try {
    return parse(localStorage.getItem(KEY))
  } catch {
    return EMPTY // Storage is blocked: the cart still works until the page closes.
  }
}

let cart = load()
let additions = 0
const listeners = new Set<() => void>()

function publish(next: Cart) {
  cart = next
  listeners.forEach((listener) => listener())
}

function save(next: Cart) {
  try {
    // Pairs, because objects do not keep the order of number-like keys.
    localStorage.setItem(KEY, JSON.stringify(Object.entries(next)))
  } catch {
    // Same as above.
  }
  publish(next)
}

// Other tabs of the shop share the same bag.
window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) publish(load())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useCart = () => useSyncExternalStore(subscribe, () => cart)

/** Goes up with every can added, to restart the counter's pulse. */
export const useAdditions = () => useSyncExternalStore(subscribe, () => additions)

/** A negative count takes cans out. */
export function addCans(id: string, count: number) {
  const before = cart[id] ?? 0
  const after = Math.min(before + count, MAX_PER_FLAVOR)
  const next = { ...cart, [id]: after }
  if (after <= 0) delete next[id]
  if (after > before) additions++
  save(next)
}

export const clearCart = () => save(EMPTY)

export const countCans = (cart: Cart) => Object.values(cart).reduce((sum, count) => sum + count, 0)

export const isFull = (count: number) => count >= MAX_PER_FLAVOR

export const formatPrice = (cans: number) => `$${(cans * CAN_PRICE).toLocaleString('en-US')}`

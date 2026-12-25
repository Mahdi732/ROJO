import { useSyncExternalStore } from 'react'
import { CAN_PRICE, FLAVORS } from '../config/flavors'
import { deal } from '../scene/packaging/packing'
import { getColumns, getHomes, MAX_BOXES, SLOTS } from '../scene/packaging/roomLayout'
import { countCans, type Cart } from './cart'

export type Location =
  | { type: 'slot'; boxId: string; slotIndex: number }
  | { type: 'loose'; position: [number, number, number]; quaternion: [number, number, number, number] }

export interface SavedBox {
  boxId: string
  position: [number, number]
  rotationY: number
  isOpen: boolean
}

export interface SavedCan {
  canId: string
  flavorId: string
  location: Location
}

/** Everything in the 3D room, exactly as it was left. */
export interface SavedScene {
  boxes: SavedBox[]
  cans: SavedCan[]
}

export interface Order {
  id: string
  orderNumber: number
  createdAt: string
  /** Dollars. */
  total: number
  totalCans: number
  boxCount: number
  items: { flavorId: string; count: number }[]
  /** Boxes side by side when neat; chosen for the screen the order was placed on. */
  columns: number
  scene: SavedScene
}

const KEY = 'rojo_orders_v1'
/** The order last looked at, shown first next time. */
const CURRENT_KEY = 'rojo_orders_current'
const NONE: readonly Order[] = []

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isNumbers = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every((entry) => Number.isFinite(entry))
const isCount = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0
const isFlavor = (value: unknown): value is string => FLAVORS.some(({ id }) => id === value)

function isScene(value: unknown): value is SavedScene {
  if (!isRecord(value) || !Array.isArray(value.boxes) || !Array.isArray(value.cans)) return false
  const boxes = new Set<unknown>()
  for (const box of value.boxes as unknown[]) {
    if (!isRecord(box) || typeof box.boxId !== 'string' || boxes.has(box.boxId)) return false
    if (!isNumbers(box.position, 2) || !Number.isFinite(box.rotationY) || typeof box.isOpen !== 'boolean') return false
    boxes.add(box.boxId)
  }
  if (boxes.size === 0 || boxes.size > MAX_BOXES || value.cans.length > boxes.size * SLOTS) return false
  const taken = new Set<string>()
  return (value.cans as unknown[]).every((can) => {
    if (!isRecord(can) || typeof can.canId !== 'string' || !isFlavor(can.flavorId) || !isRecord(can.location)) return false
    const { type, boxId, slotIndex, position, quaternion } = can.location
    if (type === 'loose') return isNumbers(position, 3) && isNumbers(quaternion, 4) && Math.hypot(...quaternion) > 0.5
    const slot = `${String(boxId)}/${String(slotIndex)}`
    if (type !== 'slot' || !boxes.has(boxId) || taken.has(slot)) return false
    taken.add(slot)
    return Number.isInteger(slotIndex) && Number(slotIndex) >= 0 && Number(slotIndex) < SLOTS
  })
}

/** Storage may be stale or edited by hand: orders that make no sense are left out. */
const isOrder = (value: unknown): value is Order =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.createdAt === 'string' &&
  Number.isFinite(value.total) &&
  [value.orderNumber, value.totalCans, value.boxCount, value.columns].every(isCount) &&
  Array.isArray(value.items) &&
  isScene(value.scene)

function load(): readonly Order[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter(isOrder) : NONE
  } catch {
    return NONE // Storage is blocked or garbled: orders last until the page closes.
  }
}

let orders = load()
const listeners = new Set<() => void>()

function publish(next: readonly Order[]) {
  orders = next
  listeners.forEach((listener) => listener())
}

/** Starts from what is stored now, so another tab's changes are kept. */
function update(change: (orders: readonly Order[]) => readonly Order[]) {
  const stored = load()
  const next = change(stored.length > 0 ? stored : orders)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Same as above.
  }
  publish(next)
}

window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) publish(load())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useOrders = () => useSyncExternalStore(subscribe, () => orders)

/** The order to open with: the one last looked at, or the newest. */
export function getCurrentOrder(): string | null {
  let last: string | null = null
  try {
    last = localStorage.getItem(CURRENT_KEY)
  } catch {
    // Same as above.
  }
  return (orders.find(({ id }) => id === last) ?? orders.at(-1))?.id ?? null
}

export function setCurrentOrder(id: string) {
  try {
    localStorage.setItem(CURRENT_KEY, id)
  } catch {
    // Same as above.
  }
}

/** Files a placed order away: every can in its slot, every box closed and in line. */
export function addOrder(cart: Cart, tall: boolean) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  const totalCans = countCans(cart)
  const boxCount = Math.ceil(totalCans / SLOTS)
  const shown = Math.min(boxCount, MAX_BOXES)
  const columns = getColumns(shown, tall)
  // The same mix, box by box, that was packed in Checkout.
  const cans = deal(FLAVORS.map((flavor) => cart[flavor.id] ?? 0)).slice(0, shown * SLOTS)
  const scene: SavedScene = {
    boxes: getHomes(shown, columns).map((position, index) => ({
      boxId: `box-${index + 1}`,
      position,
      rotationY: 0,
      isOpen: false,
    })),
    cans: cans.map((flavor, index) => ({
      canId: `can-${index + 1}`,
      flavorId: FLAVORS[flavor].id,
      location: { type: 'slot', boxId: `box-${Math.floor(index / SLOTS) + 1}`, slotIndex: index % SLOTS },
    })),
  }
  update((orders) => [
    ...orders,
    {
      id,
      orderNumber: Math.max(0, ...orders.map((order) => order.orderNumber)) + 1,
      createdAt: new Date().toISOString(),
      total: totalCans * CAN_PRICE,
      totalCans,
      boxCount,
      items: Object.entries(cart).map(([flavorId, count]) => ({ flavorId, count })),
      columns,
      scene,
    },
  ])
  setCurrentOrder(id)
}

export const saveScene = (id: string, scene: SavedScene) =>
  update((orders) => orders.map((order) => (order.id === id ? { ...order, scene } : order)))

export const formatOrderNumber = (orderNumber: number) => `#${String(orderNumber).padStart(2, '0')}`

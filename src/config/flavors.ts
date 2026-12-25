/**
 * Single source of truth for the flavor line-up.
 * Rename a flavor or retune its glow here; nothing else needs to change.
 */
export interface Flavor {
  id: string
  name: string
  /** Small monospace line above the name. */
  meta: string
  model: string
  /** Studio glow behind the cans: brightest core, then its falloff. */
  glow: { core: string; mid: string }
  /** Color the can throws onto the studio floor. */
  floorTint: string
}

export const FLAVORS: readonly Flavor[] = [
  {
    id: '01',
    name: 'Blood Citrus',
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_01.glb',
    glow: { core: '#b80d18', mid: '#9e0b14' },
    floorTint: '#d8b9a4',
  },
  {
    id: '02',
    name: 'Noir Berry', // TODO: temporary name, replace with the final one
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_02.glb',
    glow: { core: '#a80a35', mid: '#86092a' },
    floorTint: '#5b2a30',
  },
  {
    id: '03',
    name: 'Ruby Spice', // TODO: temporary name, replace with the final one
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_03.glb',
    glow: { core: '#c4210f', mid: '#a0140c' },
    floorTint: '#a01c1a',
  },
]

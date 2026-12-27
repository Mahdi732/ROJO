import { ShoppingBag } from 'lucide-react'
import type { MouseEvent } from 'react'
import { goToScene, useSceneIndex } from '../scenes/director'
import { SCENES } from '../scenes/registry'
import { countCans, useCart } from '../store/cart'
import { BagCount } from './BagCount'

const LINKS = [
  { label: 'Flavors', href: '#flavors' },
  { label: 'Our Craft', href: '#our-craft' },
  { label: 'Story', href: '#story' },
]

/** The address is kept by the director; the link itself is for sharing and new tabs. */
const follow = (event: MouseEvent<HTMLAnchorElement>) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return
  event.preventDefault()
  goToScene(event.currentTarget.hash.slice(1))
}

export function Navbar({ onOpenBag }: { onOpenBag: () => void }) {
  const count = countCans(useCart())
  const active = SCENES[useSceneIndex()].section
  return (
    <header className="navbar">
      <a className="navbar__brand" href="#top" onClick={follow} aria-label="ROJO home">
        ROJO
      </a>
      <nav className="navbar__links" aria-label="Main">
        {LINKS.map((link) => (
          <a key={link.href} href={link.href} onClick={follow} aria-current={link.href === `#${active}` ? 'location' : undefined}>
            {link.label}
          </a>
        ))}
      </nav>
      <button
        type="button"
        className="navbar__bag"
        aria-label={`Bag, ${count} ${count === 1 ? 'item' : 'items'}`}
        aria-haspopup="dialog"
        onClick={onOpenBag}
      >
        <ShoppingBag size={22} strokeWidth={1.6} aria-hidden="true" />
        <span>
          <span className="navbar__bag-word">Bag </span>
          <BagCount />
        </span>
      </button>
    </header>
  )
}

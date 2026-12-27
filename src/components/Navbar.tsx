import { ShoppingBag } from 'lucide-react'
import { countCans, useCart } from '../store/cart'
import { BagCount } from './BagCount'
import { useActiveSection } from './useActiveSection'

const LINKS = [
  { label: 'Flavors', href: '#flavors' },
  { label: 'Our Craft', href: '#our-craft' },
  { label: 'Story', href: '#story' },
]
const SECTIONS = LINKS.map((link) => link.href.slice(1))

export function Navbar({ onOpenBag }: { onOpenBag: () => void }) {
  const count = countCans(useCart())
  const active = useActiveSection(SECTIONS)
  return (
    <header className="navbar">
      <a className="navbar__brand" href="#top" aria-label="ROJO home">
        ROJO
      </a>
      <nav className="navbar__links" aria-label="Main">
        {LINKS.map((link) => (
          <a key={link.href} href={link.href} aria-current={link.href === `#${active}` ? 'location' : undefined}>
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

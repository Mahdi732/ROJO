import { ShoppingBag } from 'lucide-react'

const LINKS = [
  { label: 'Flavors', href: '#flavors' },
  { label: 'Our Craft', href: '#our-craft' },
  { label: 'Story', href: '#story' },
]

export function Navbar() {
  return (
    <header className="navbar">
      <a className="navbar__brand" href="#top" aria-label="ROJO home">
        ROJO
      </a>
      <nav className="navbar__links" aria-label="Main">
        {LINKS.map((link) => (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        ))}
      </nav>
      <button type="button" className="navbar__bag" aria-label="Bag, 0 items">
        <ShoppingBag size={22} strokeWidth={1.6} aria-hidden="true" />
        <span>
          <span className="navbar__bag-word">Bag </span>(0)
        </span>
      </button>
    </header>
  )
}

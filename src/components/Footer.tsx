import type { MouseEvent } from 'react'
import type { PageContext } from '../scenes/registry'

const LINKS = [
  { label: 'Flavors', id: 'flavors' },
  { label: 'Our Craft', id: 'our-craft' },
  { label: 'Story', id: 'story' },
]

/** The quiet end of the page: ways back, and the small print. */
export function Footer({ inert, go, openBag }: Pick<PageContext, 'go' | 'openBag'> & { inert: boolean }) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    go(event.currentTarget.hash.slice(1))
  }
  return (
    <footer className="footer" inert={inert}>
      <span className="footer__line" />
      <div className="footer__row">
        <p className="footer__brand footer__rise">
          <span>ROJO</span>
          <span>Pressed cold. Kept quiet.</span>
        </p>
        <nav className="footer__links footer__rise" aria-label="Footer">
          {LINKS.map(({ label, id }) => (
            <a key={id} href={`#${id}`} onClick={follow}>
              {label}
            </a>
          ))}
          <button type="button" aria-haspopup="dialog" onClick={() => openBag('cart')}>
            Cart
          </button>
          <button type="button" aria-haspopup="dialog" onClick={() => openBag('orders')}>
            Orders
          </button>
        </nav>
        <a className="footer__top footer__rise" href="#top" onClick={follow}>
          ↑ Top
        </a>
      </div>
      <p className="footer__small footer__rise">
        <span>© 2026 ROJO</span>
        <span>Cold-pressed · 330ml</span>
      </p>
    </footer>
  )
}

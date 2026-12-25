import { countCans, useAdditions, useCart } from '../store/cart'

/** "(3)", with a soft pulse whenever a can goes in. */
export function BagCount() {
  const count = countCans(useCart())
  const additions = useAdditions()
  return (
    <span key={additions} className="bag-count" data-pulse={additions > 0}>
      ({count})
    </span>
  )
}

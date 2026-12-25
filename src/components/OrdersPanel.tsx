import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, type Ref } from 'react'
import { formatOrderNumber, type Order } from '../store/orders'
import { plural } from './plural'

export type RoomState = 'clean' | 'messy' | 'cleaning'

interface Props {
  title: Ref<HTMLHeadingElement>
  orders: readonly Order[]
  order: Order | null
  state: RoomState
  /** Asks whether to tidy up a room that was left in a mess. */
  asking: boolean
  /** Just became tidy. */
  spotless: boolean
  onSelect: (id: string) => void
  onBack: () => void
  onClean: () => void
  onDismiss: () => void
}

/** The interface over the 3D order room: which order, what to do, and Auto Clean. */
export function OrdersPanel({ title, orders, order, state, asking, spotless, onSelect, onBack, onClean, onDismiss }: Props) {
  const switcher = useRef<HTMLElement>(null)
  const active = order?.id
  // With many orders the current one may start out of sight.
  useEffect(() => {
    switcher.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  const verb = window.matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'
  return (
    <section className="orders" inert={order === null} aria-labelledby="orders-title">
      <button type="button" className="checkout__back" onClick={onBack}>
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
        Cart
      </button>
      <h2 id="orders-title" ref={title} className="checkout__title" tabIndex={-1}>
        Orders
      </h2>

      {orders.length > 1 && (
        <nav ref={switcher} className="orders__switcher" aria-label="Past orders">
          {orders.map(({ id, orderNumber }) => (
            <button key={id} type="button" aria-current={id === active || undefined} onClick={() => onSelect(id)}>
              {formatOrderNumber(orderNumber)}
            </button>
          ))}
        </nav>
      )}

      {asking && (
        <div className="orders__ask" role="group" aria-labelledby="orders-ask">
          <p id="orders-ask" role="status">
            Don&apos;t you want to clean your mess?
          </p>
          <div>
            <button type="button" onClick={onClean}>
              Auto Clean
            </button>
            <button type="button" onClick={onDismiss}>
              I&apos;ll do it
            </button>
          </div>
        </div>
      )}

      {order && (
        <div className="checkout__bar orders__bar">
          <p className="checkout__count">
            Order {formatOrderNumber(order.orderNumber)} · {plural(order.totalCans, 'Can')} · {plural(order.boxCount, 'Box', 'Boxes')}
          </p>
          <p className="orders__cue" role="status">
            {/* Keyed, so each line fades in. */}
            <span key={String(spotless)}>{spotless ? 'All spotless.' : `${verb} box to open · Drag cans`}</span>
          </p>
          <button type="button" className="orders__clean" disabled={state !== 'messy'} onClick={onClean}>
            Auto Clean
          </button>
        </div>
      )}
    </section>
  )
}

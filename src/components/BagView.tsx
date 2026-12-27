import { ArrowLeft, ArrowRight, Minus, Plus, X } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type AnimationEvent } from 'react'
import { FLAVORS } from '../config/flavors'
import { addCans, clearCart, countCans, formatPrice, isFull, useCart, type Cart } from '../store/cart'
import { addOrder, getCurrentOrder, saveScene, setCurrentOrder, useOrders, type SavedScene } from '../store/orders'
import { goToScene } from '../scenes/director'
import { isMessy } from '../scene/packaging/roomLayout'
import type { RoomHandle } from '../scene/packaging/OrderBoxes'
import { OrdersPanel, type RoomState } from './OrdersPanel'
import { plural } from './plural'
import { SceneBoundary } from './SceneBoundary'
import { SceneFallback } from './SceneFallback'

const BagStage = lazy(() => import('../scene/packaging/BagStage'))

const CANS_PER_BOX = 5

const STATUS = { packing: 'Packing order...', ready: 'Ready to ship', shipping: 'On its way' }

export type BagStart = 'cart' | 'orders'

/** Cart, Checkout and past Orders: three steps over one 3D stage, in a native modal dialog. */
export function BagView({ start, onClose }: { start: BagStart; onClose: () => void }) {
  const cart = useCart()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const checkoutTitle = useRef<HTMLHeadingElement>(null)
  const progress = useRef<HTMLSpanElement>(null)
  const [closing, setClosing] = useState(false)
  /** What is being packed. Set while in Checkout, frozen so a cleared cart does not show. */
  const [order, setOrder] = useState<Cart | null>(null)
  const [phase, setPhase] = useState<keyof typeof STATUS>('packing')
  const [overflowing, setOverflowing] = useState(false)
  const [ready, setReady] = useState(false)
  /** No 3D on this device: nothing will be packed or driven off, so ordering must not wait for it. */
  const [flat, setFlat] = useState(false)

  const orders = useOrders()
  const ordersTitle = useRef<HTMLHeadingElement>(null)
  const room = useRef<RoomHandle>(null)
  /** Opened on Orders: the order to begin with. Without any, the cart it is. */
  const [first] = useState(() => (start === 'orders' && orders.find(({ id }) => id === getCurrentOrder())) || null)
  const [startsMessy] = useState(() => first !== null && isMessy(first.scene, first.columns))
  /** The past order on show, if any. */
  const [viewing, setViewing] = useState<string | null>(first?.id ?? null)
  const [roomReady, setRoomReady] = useState(false)
  const [roomState, setRoomState] = useState<RoomState>(startsMessy ? 'messy' : 'clean')
  const [asking, setAsking] = useState(startsMessy)
  const [spotless, setSpotless] = useState(false)
  const switching = useRef<ReturnType<typeof setTimeout>>(undefined)
  const viewed = orders.find(({ id }) => id === viewing) ?? null

  const total = countCans(cart)
  const orderTotal = countCans(order ?? cart)
  const boxes = Math.ceil(orderTotal / CANS_PER_BOX)

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const step = viewed ? 'orders' : order ? 'checkout' : 'cart'
  const lastStep = useRef(step)
  // After the switch: until then the new step is inert and cannot take focus.
  useEffect(() => {
    if (lastStep.current === step) return
    lastStep.current = step
    const heading = { cart: title, checkout: checkoutTitle, orders: ordersTitle }[step]
    heading.current?.focus()
  }, [step])

  useEffect(() => {
    if (!spotless) return
    const timer = setTimeout(() => setSpotless(false), 3200)
    return () => clearTimeout(timer)
  }, [spotless])

  useEffect(() => () => clearTimeout(switching.current), [])

  const showOrder = (id: string | null) => {
    clearTimeout(switching.current)
    if (id === viewing) return setRoomReady(true)
    const next = orders.find((order) => order.id === id)
    const messy = next !== undefined && isMessy(next.scene, next.columns)
    const show = () => {
      setRoomState(messy ? 'messy' : 'clean')
      setAsking(messy)
      setSpotless(false)
      setViewing(id)
      if (id) setCurrentOrder(id)
    }
    setRoomReady(false)
    // From one order to another the picture dips to dark first.
    if (viewing && id) switching.current = setTimeout(show, 260)
    else show()
  }
  const dismiss = useCallback(() => setAsking(false), [])
  const openOrders = () => showOrder(getCurrentOrder())
  const cleanRoom = () => {
    setAsking(false)
    setRoomState('cleaning')
    room.current?.clean()
  }
  const ordersLink = orders.length > 0 && (
    <button type="button" className="cart__orders" onClick={openOrders}>
      My Orders ({orders.length})
    </button>
  )

  /** Files the order away before the bag is emptied, so it survives leaving early. */
  const placeOrder = () => {
    if (order) addOrder(order, window.innerWidth / window.innerHeight < 1.1)
    if (flat) finish()
    else setPhase('shipping')
  }

  /** The order has left: empty the bag and fade back to the top of the page. */
  const finish = () => {
    clearCart()
    goToScene('top', { instant: true })
    setClosing(true)
  }
  const close = () => (phase === 'shipping' ? finish() : setClosing(true))

  const backToFlavors = () => {
    goToScene('flavors', { instant: true })
    setClosing(true)
  }

  const checkOut = () => {
    setPhase(flat ? 'ready' : 'packing')
    setOrder(cart)
  }

  const removeOne = (id: string, count: number) => {
    addCans(id, -1)
    // The row is gone, and the focused button with it.
    if (count === 1) title.current?.focus()
  }

  return (
    <dialog
      ref={dialog}
      className="bag"
      data-step={step}
      data-closing={closing}
      aria-labelledby={viewed ? 'orders-title' : order ? 'checkout-title' : 'cart-title'}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose()
      }}
      onAnimationEnd={(event: AnimationEvent) => {
        if (closing && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="bag__stage" data-ready={flat || (viewed ? roomReady : ready)} aria-hidden="true">
        <SceneBoundary fallback={<SceneFallback />} onFail={() => setFlat(true)}>
          <Suspense fallback={null}>
            <BagStage
              cart={cart}
              order={order}
              room={viewed}
              roomEvents={{
                ref: room,
                onMessy: (messy) => setRoomState((state) => (messy ? (state === 'cleaning' ? state : 'messy') : 'clean')),
                onSpotless: () => setSpotless(true),
                onSave: (scene: SavedScene) => viewed && saveScene(viewed.id, scene),
                onTouch: dismiss,
              }}
              onRoomReady={() => setRoomReady(true)}
              shipping={phase === 'shipping'}
              onOverflow={setOverflowing}
              onProgress={(share) => progress.current?.style.setProperty('scale', `${share} 1`)}
              onPacked={() => setPhase('ready')}
              onShipped={finish}
              onReady={() => setReady(true)}
            />
          </Suspense>
        </SceneBoundary>
        <span className="loader__track bag__loading" />
      </div>

      <button type="button" className="round bag__close" aria-label="Close" onClick={close}>
        <X size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>

      <section className="cart" inert={order !== null || viewed !== null} aria-labelledby="cart-title">
        <p className="cart__brand" aria-hidden="true">
          ROJO
        </p>
        <div className="cart__notes" role="status">
          {overflowing && !order && !viewed && ready && (
            <>
              <p className="cart__toast">Can your PC handle this much?</p>
              <p className="cart__overflow">Cart overflowing</p>
            </>
          )}
        </div>

        <p className="cart__hint" data-ready={ready} aria-hidden="true">
          Drag basket to turn &amp; shake
        </p>

        <div className="cart__panel">
          <h2 id="cart-title" ref={title} className="cart__title" tabIndex={-1}>
            Cart
          </h2>
          {total === 0 ? (
            <div className="cart__empty">
              <p>Your cart is empty</p>
              <button type="button" onClick={backToFlavors}>
                <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
                Back to flavors
              </button>
              {ordersLink}
            </div>
          ) : (
            <>
              <ul className="cart__lines">
                {Object.entries(cart).map(([id, count]) => {
                  const name = FLAVORS.find((flavor) => flavor.id === id)?.name
                  return (
                    <li key={id}>
                      <p className="cart__name">
                        {id} · {name}
                        <span>{plural(count, 'Can')}</span>
                      </p>
                      <div className="cart__stepper" role="group" aria-label={`${name} quantity`}>
                        <button type="button" aria-label="Remove one" onClick={() => removeOne(id, count)}>
                          <Minus size={16} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Add one"
                          disabled={isFull(count)}
                          onClick={() => addCans(id, 1)}
                        >
                          <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                      <p className="cart__price">{formatPrice(count)}</p>
                    </li>
                  )
                })}
              </ul>
              <div className="cart__foot">
                <p className="cart__total">
                  <span>Total</span>
                  <span>{formatPrice(total)}</span>
                </p>
                <button type="button" className="cart__checkout" onClick={checkOut}>
                  Checkout
                  <ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" />
                </button>
                {ordersLink}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="checkout" inert={order === null} aria-labelledby="checkout-title">
        <button
          type="button"
          className="checkout__back"
          disabled={phase === 'shipping'}
          onClick={() => setOrder(null)}
        >
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
          Cart
        </button>
        <h2 id="checkout-title" ref={checkoutTitle} className="checkout__title" tabIndex={-1}>
          Checkout
        </h2>
        <div className="checkout__bar" data-phase={phase}>
          <p className="checkout__count">
            {plural(orderTotal, 'Can')} · {plural(boxes, 'Box', 'Boxes')}
          </p>
          <div className="checkout__status">
            <p role="status">{STATUS[phase]}</p>
            <span className="checkout__track">
              <span ref={progress} />
            </span>
          </div>
          <button
            type="button"
            className="checkout__order"
            disabled={phase !== 'ready'}
            onClick={placeOrder}
          >
            Place Order · {formatPrice(orderTotal)}
          </button>
        </div>
      </section>

      <OrdersPanel
        title={ordersTitle}
        orders={orders}
        order={viewed}
        state={roomState}
        asking={asking && roomReady}
        spotless={spotless}
        onSelect={showOrder}
        onBack={() => showOrder(null)}
        onClean={cleanRoom}
        onDismiss={dismiss}
      />
    </dialog>
  )
}

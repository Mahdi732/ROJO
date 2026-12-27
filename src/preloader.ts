/*
 * The first thing on screen. Its markup and style sit in index.html, so it shows
 * before any script has arrived; this only moves the line and takes it away.
 */

/** However slow the cans are, the page opens after this. */
const PATIENCE = 12_000

const root = () => document.getElementById('preloader')
let reached = 0

/** Share of the hero that has loaded, 0 to 1. The line never runs backward. */
export function setLoadProgress(share: number) {
  reached = Math.max(reached, Math.min(share, 1))
  root()?.style.setProperty('--loaded', reached.toFixed(3))
}

/** Lets the line finish, then fades to the page. */
export function finishLoading() {
  const element = root()
  if (!element || element.dataset.done) return
  element.dataset.done = 'true'
  setLoadProgress(1)
  setTimeout(() => element.remove(), 1200)
}

export const isPreloading = () => {
  const element = root()
  return element !== null && !element.dataset.done
}

setLoadProgress(0.12)
setTimeout(finishLoading, PATIENCE)

import { Component, type ReactNode } from 'react'

let webgl: boolean | undefined

/** Asked once. The canvas reports a missing WebGL too late for an error boundary to notice. */
function hasWebGL() {
  try {
    webgl ??= document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    webgl = false
  }
  return webgl
}

interface Props {
  children: ReactNode
  /** Shown in place of a 3D view that cannot run. */
  fallback?: ReactNode
  onFail?: () => void
}

/** If WebGL or a model fails, everything around the 3D view stays usable. */
export class SceneBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: !hasWebGL() }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidMount() {
    if (this.state.failed) this.props.onFail?.()
  }

  componentDidCatch(error: unknown) {
    console.error('3D scene failed to load', error)
    this.props.onFail?.()
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

import { Component, type ReactNode } from 'react'

/** If WebGL or a model fails, keep the typographic hero usable without the cans. */
export class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('3D scene failed to load', error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

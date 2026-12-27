/** Stands in for a 3D view on devices without WebGL. */
export function SceneFallback() {
  return (
    <p className="scene-fallback" role="status">
      The 3D view is not available on this device.
    </p>
  )
}

import { goToScene, useSceneIndex } from '../scenes/director'
import { SCENES } from '../scenes/registry'

/** Where you are in the story, and a way to jump. */
export function StepRail() {
  const current = useSceneIndex()
  return (
    <nav className="rail" aria-label="Scenes">
      {SCENES.map((scene, index) => (
        <button
          key={scene.id}
          type="button"
          aria-label={scene.label}
          aria-current={index === current ? 'step' : undefined}
          onClick={() => goToScene(scene.id)}
        />
      ))}
    </nav>
  )
}

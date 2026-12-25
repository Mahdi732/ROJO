import { HERO_FLAVORS } from '../config/flavors'

interface Props {
  active: number
  onSelect: (index: number) => void
}

export function FlavorSwitcher({ active, onSelect }: Props) {
  return (
    <div className="switcher">
      <div className="switcher__buttons" role="group" aria-label="Choose a flavor">
        {HERO_FLAVORS.map((flavor, index) => (
          <button
            key={flavor.id}
            type="button"
            className="switcher__button"
            aria-pressed={index === active}
            aria-label={`${flavor.id} ${flavor.name}`}
            onClick={() => onSelect(index)}
          >
            {flavor.id}
          </button>
        ))}
      </div>
      <p className="switcher__hint">Drag to explore</p>
    </div>
  )
}

import { useSyncExternalStore } from 'react'
import { ANY_SEASON } from '../data/festivals'
import { isSoundOn, onSoundChange, setSound } from '../data/fxSound'

// Sound on/off for the seasonal hero effects; only shown while one is running.
export function FxSoundToggle() {
  const on = useSyncExternalStore(onSoundChange, isSoundOn)
  if (!ANY_SEASON) return null
  return (
    <button
      type="button"
      className="hero-fx-sound"
      aria-pressed={on}
      aria-label={on ? 'Turn effect sounds off' : 'Turn effect sounds on'}
      onClick={() => setSound(!on)}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H2v6h4l5 4V5z" />
        {on ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="m22 9-6 6M16 9l6 6" />}
      </svg>
      <span>{on ? 'Sound on' : 'Sound off'}</span>
    </button>
  )
}

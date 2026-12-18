interface RepeatToggleProps {
  on: boolean
  onChange: (on: boolean) => void
  /** What the task is called, for screen readers. */
  label: string
}

/** A small loop button: when it's on, the task comes back every day. */
export default function RepeatToggle({ on, onChange, label }: RepeatToggleProps) {
  return (
    <button
      type="button"
      className={`todo-repeat${on ? ' is-on' : ''}`}
      onClick={() => onChange(!on)}
      aria-pressed={on}
      aria-label={label}
      title={on ? 'Comes back every day. Tap to stop.' : 'Make it come back every day'}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M17 2l4 4-4 4" />
        <path d="M3 11V9a3 3 0 0 1 3-3h15" />
        <path d="M7 22l-4-4 4-4" />
        <path d="M21 13v2a3 3 0 0 1-3 3H3" />
      </svg>
    </button>
  )
}

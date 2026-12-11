import type { Flag as FlagColors } from '../server/engine/types.ts'
import type { ReactNode } from 'react'

const PATHS = {
  logo: 'M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-4.3-4.3M8 11l2 2 4-4',
  globe: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  plus: 'M12 5v14M5 12h14',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21a8 8 0 0 1 16 0',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 16.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7',
  back: 'M15 18l-6-6 6-6',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  warn: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  question: 'M9 9a3 3 0 1 1 4.2 2.8c-.8.4-1.2 1-1.2 2.2M12 18h.01',
}

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

/** A short line that opens to show its explanation. */
export function Row({ lead, title, end, children }: { lead?: ReactNode; title: string; end?: ReactNode; children: ReactNode }) {
  return (
    <details className="row">
      <summary>
        {lead}
        <span className="row-title">{title}</span>
        {end}
      </summary>
      <div className="row-body">{children}</div>
    </details>
  )
}

/** A country's flag, drawn from its radar's manifest. Decorative: the radar's name is next to it. */
export function Flag({ flag }: { flag: FlagColors }) {
  const width = 24 / flag.stripes.length
  return (
    <svg className="flag" width="24" height="16" viewBox="0 0 24 16" aria-hidden="true">
      {flag.stripes.map((color, index) => <rect key={index} x={index * width} width={width} height="16" fill={color} />)}
      {flag.emblem && <circle cx="12" cy="8" r="2.6" fill={flag.emblem} />}
    </svg>
  )
}

export function PackBadge({ id, always, flag }: { id: string; always: boolean; flag?: FlagColors }) {
  if (always) return <Icon name="globe" />
  return flag ? <Flag flag={flag} /> : <span className="code">{id.toUpperCase()}</span>
}

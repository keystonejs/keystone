import type { ReactNode } from 'react'

export function Syntax({ kind, children }: { kind: string; children: ReactNode }) {
  return <span className={`api-token-${kind}`}>{children}</span>
}

export function Indent({ children }: { children: ReactNode }) {
  return <div className="api-indent">{children}</div>
}

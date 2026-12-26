import codex from './marks/codex-color.svg?inline'
import claude from './marks/claudecode-color.svg?inline'
import mcp from './marks/mcp.svg?inline'
import github from './marks/github.svg?inline'
import symbol from './marks/mark.svg?inline'

export const brands = { Codex: codex, 'Claude Code': claude, JSON: mcp, GitHub: github }
export function BrandIcon({ name }: { name: keyof typeof brands }) {
  return <img className="brand-icon" aria-hidden="true" alt="" src={brands[name]} />
}
export function Logo() {
  return (
    <span className="wordmark">
      <img src={symbol} alt="" />
      200ish
    </span>
  )
}

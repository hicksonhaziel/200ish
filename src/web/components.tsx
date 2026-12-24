import { useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  Copy,
  X,
  ArrowUpRight,
  FileInput,
  FileCheck2,
  Terminal,
  PanelsTopLeft,
  Cable,
} from 'lucide-react'
import { REPO } from './model'

export type Panel = 'local' | 'mcp' | 'import' | 'help' | null
export function Logo() {
  return (
    <span className="wordmark">
      <span>200</span>
      <i>ish</i>
    </span>
  )
}

export function Header({
  open,
  reset,
  check,
  lab,
  mode,
  back,
}: {
  open: (v: Panel) => void
  reset: () => void
  check: () => void
  mode: 'playground' | 'record' | 'file' | 'lab'
  lab: (() => void) | null
  back: () => void
}) {
  return (
    <header className="masthead">
      <div className="wrap topbar flex items-center">
        <button className="brand" aria-label="200ish home" onClick={reset}>
          <Logo />
        </button>
        <nav className="flex items-center" aria-label="Workspace">
          <button
            className={'nav-item' + (mode === 'playground' ? ' active' : '')}
            aria-current={mode === 'playground' ? 'page' : undefined}
            onClick={back}
          >
            <PanelsTopLeft />
            Playground
          </button>
          <button
            className={'nav-item' + (mode === 'file' ? ' active' : '')}
            aria-current={mode === 'file' ? 'page' : undefined}
            onClick={check}
          >
            <FileCheck2 />
            Check CSV
          </button>
          <button
            className={'nav-item' + (mode === 'lab' ? ' active' : '')}
            aria-current={mode === 'lab' ? 'page' : undefined}
            onClick={lab ?? (() => open('local'))}
          >
            <Terminal />
            {lab ? 'Local lab' : 'Local CLI'}
          </button>
          <button className="nav-item" onClick={() => open('mcp')}>
            <Cable />
            MCP
          </button>
        </nav>
        <div className="head-actions flex items-center ml-auto">
          <button className="quiet" onClick={() => open('import')}>
            <FileInput />
            Import trace
          </button>
          <a href={REPO} className="quiet github" target="_blank" rel="noreferrer">
            GitHub
            <ArrowUpRight />
          </a>
        </div>
      </div>
    </header>
  )
}

export function CopyButton({
  text,
  label = 'Copy',
  className = 'icon-btn',
  children,
  success = 'Copied',
}: {
  text: string
  label?: string
  className?: string
  children?: ReactNode
  success?: string
}) {
  const [done, setDone] = useState(false)
  const [manual, setManual] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setDone(false), 1800)
    } catch {
      setManual(true)
    }
  }
  return (
    <>
      <button
        className={className}
        aria-label={done ? success + ' · ' + label : label}
        title={label}
        onClick={copy}
      >
        {done ? (
          <>
            <Check />
            {children && success}
          </>
        ) : (
          (children ?? <Copy />)
        )}
        <span role="status" className="sr-only">
          {done ? success : ''}
        </span>
      </button>
      {manual && (
        <Modal title={label} onClose={() => setManual(false)}>
          <p>Clipboard access is unavailable. Select and copy the text below.</p>
          <textarea
            aria-label={label}
            className="manual-copy"
            readOnly
            onFocus={(e) => e.currentTarget.select()}
            value={text}
          />
        </Modal>
      )}
    </>
  )
}

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={wide ? 'modal wide' : 'modal'}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-body">
        <div className="modal-head flex items-center justify-between">
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Snippet({
  text,
  label = 'Copy command',
  scrollable = false,
}: {
  text: string
  label?: string
  scrollable?: boolean
}) {
  return (
    <div className="snippet">
      <pre tabIndex={scrollable ? 0 : undefined}>{text}</pre>
      <CopyButton label={label} text={text} />
    </div>
  )
}

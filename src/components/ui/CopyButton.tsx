import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

interface CopyButtonProps {
  value: string
  label?: string
  className?: string
  size?: 'xs' | 'sm'
}

export default function CopyButton({
  value,
  label = 'Copy to clipboard',
  className = '',
  size = 'xs',
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore clipboard permission denials
    }
  }

  const iconCls = size === 'sm' ? 'w-4 h-4' : 'w-3.5 h-3.5'

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied!' : label}
      className={`tc-print-hide relative overflow-visible inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full tc-liquid-btn text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
        copied
          ? 'bg-gradient-to-r from-indigo-500/85 via-blue-500/85 to-emerald-500/85 border border-emerald-300/60 text-white shadow-[0_6px_18px_-4px_rgba(59,130,246,0.65),inset_0_1px_0_rgba(255,255,255,0.45)]'
          : 'tc-smoked-glass hover:brightness-105'
      } ${className}`}
    >
      {copied ? (
        <span className="tc-copy-bud inline-flex items-center gap-1">
          <Check className={`${iconCls} text-white`} />
          <span className="text-white font-semibold">Copied</span>
        </span>
      ) : (
        <Copy className={iconCls} />
      )}
      {copied && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0">
          <span
            className="tc-sparkle-dot absolute -top-1 left-2 w-1 h-1 rounded-full bg-cyan-300"
            style={{ ['--tc-sx' as string]: '-6px' }}
          />
          <span
            className="tc-sparkle-dot absolute -top-1.5 right-2 w-1 h-1 rounded-full bg-emerald-300"
            style={{ ['--tc-sx' as string]: '7px' }}
          />
        </span>
      )}
    </button>
  )
}

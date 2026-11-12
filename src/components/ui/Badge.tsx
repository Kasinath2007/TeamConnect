import type { ReactNode } from 'react'

interface BadgeProps {
  children: ReactNode
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
}

const variants = {
  default: 'bg-white/15 text-slate-100 border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]',
  success: 'bg-emerald-500/20 text-emerald-100 border-emerald-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  warning: 'bg-amber-400/20 text-amber-100 border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  danger: 'bg-rose-500/25 text-rose-100 border-rose-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  info: 'bg-cyan-400/20 text-cyan-100 border-cyan-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
}

export default function Badge({ children, variant = 'default' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border backdrop-blur-sm whitespace-nowrap ${variants[variant]}`}
    >
      {children}
    </span>
  )
}

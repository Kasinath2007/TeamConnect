import type { ReactNode } from 'react'
import { useTheme } from '../../hooks/useTheme'

interface BadgeProps {
  children: ReactNode
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
}

const darkVariants = {
  default: 'bg-white/15 text-slate-100 border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]',
  success: 'bg-emerald-500/20 text-emerald-100 border-emerald-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  warning: 'bg-amber-400/20 text-amber-100 border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  danger: 'bg-rose-500/25 text-rose-100 border-rose-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  info: 'bg-cyan-400/20 text-cyan-100 border-cyan-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
}

const lightVariants = {
  default: 'bg-sky-200/75 text-slate-900 border-sky-400/55',
  success: 'bg-emerald-500/20 text-emerald-900 border-emerald-500/45',
  warning: 'bg-amber-400/25 text-amber-900 border-amber-500/50',
  danger: 'bg-rose-500/20 text-rose-900 border-rose-500/45',
  info: 'bg-cyan-500/20 text-sky-900 border-cyan-500/50',
}

export default function Badge({ children, variant = 'default' }: BadgeProps) {
  const { theme } = useTheme()
  const variants = theme === 'light' ? lightVariants : darkVariants

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border backdrop-blur-sm whitespace-nowrap ${variants[variant]}`}
    >
      {children}
    </span>
  )
}

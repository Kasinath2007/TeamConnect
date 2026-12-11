import type { ReactNode } from 'react'
import { useTheme } from '../../hooks/useTheme'

interface StatsCardProps {
  icon: ReactNode
  label: string
  value: string | number
  trend?: { value: string; positive: boolean }
  accent?: 'violet' | 'cyan' | 'pink' | 'blue'
}

const iconAccentsDark = {
  violet: 'from-violet-400/35 to-indigo-500/30 border-violet-200/45 text-violet-100',
  cyan: 'from-cyan-400/35 to-teal-500/30 border-cyan-200/45 text-cyan-100',
  pink: 'from-pink-400/35 to-rose-500/30 border-pink-200/45 text-pink-100',
  blue: 'from-blue-400/35 to-indigo-500/30 border-blue-200/45 text-blue-100',
}

const iconAccentsLight = {
  violet: 'from-violet-300/65 to-indigo-200/75 border-violet-400/55 text-violet-800',
  cyan: 'from-cyan-300/65 to-sky-200/75 border-cyan-500/50 text-cyan-900',
  pink: 'from-pink-300/65 to-rose-200/75 border-pink-400/55 text-pink-900',
  blue: 'from-blue-300/65 to-indigo-200/75 border-blue-400/55 text-blue-900',
}

export default function StatsCard({
  icon,
  label,
  value,
  trend,
  accent = 'violet',
}: StatsCardProps) {
  const { theme } = useTheme()
  const isLight = theme === 'light'
  const iconAccents = isLight ? iconAccentsLight : iconAccentsDark

  return (
    <div className="group glass-surface glass-surface-hover rounded-3xl p-5">
      <div className="flex items-center justify-between mb-3.5">
        <div
          className={`w-11 h-11 bg-gradient-to-br ${iconAccents[accent]} border rounded-2xl flex items-center justify-center tc-icon-interactive ${
            isLight
              ? 'shadow-[0_6px_14px_-4px_rgba(59,130,246,0.2)]'
              : 'shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_18px_-6px_rgba(99,68,245,0.45)]'
          }`}
        >
          {icon}
        </div>
        {trend && (
          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-full border backdrop-blur-sm ${
              trend.positive
                ? isLight
                  ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-800'
                  : 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100'
                : isLight
                ? 'bg-rose-500/20 border-rose-500/45 text-rose-800'
                : 'bg-rose-500/20 border-rose-300/40 text-rose-100'
            }`}
          >
            {trend.positive ? '↑' : '↓'} {trend.value}
          </span>
        )}
      </div>
      <p className={`text-2xl font-bold tracking-tight tabular-nums ${isLight ? 'text-slate-900' : 'text-white'}`}>
        {value}
      </p>
      <p className={`text-sm mt-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>{label}</p>
    </div>
  )
}

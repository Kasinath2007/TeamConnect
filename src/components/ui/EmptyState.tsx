import type { ReactNode } from 'react'
import { useTheme } from '../../hooks/useTheme'

interface EmptyStateProps {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}

export default function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  const { theme } = useTheme()
  const isLight = theme === 'light'

  return (
    <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
      <div
        className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 border ${
          isLight
            ? 'bg-gradient-to-br from-sky-200/85 via-indigo-200/75 to-pink-200/80 border-sky-400/55 shadow-[0_8px_20px_-6px_rgba(59,130,246,0.22)] text-indigo-700'
            : 'bg-gradient-to-br from-violet-500/30 to-cyan-400/25 border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] text-cyan-100'
        }`}
      >
        {icon}
      </div>
      <h3 className={`text-lg font-semibold mb-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
        {title}
      </h3>
      <p className={`text-sm max-w-sm mb-6 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
        {description}
      </p>
      {action}
    </div>
  )
}

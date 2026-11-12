import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}

export default function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500/30 to-cyan-400/25 border border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] flex items-center justify-center mb-4 text-cyan-100">
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-white mb-1">{title}</h3>
      <p className="text-slate-200 text-sm max-w-sm mb-6">{description}</p>
      {action}
    </div>
  )
}

import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'aqua' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  children: ReactNode
  icon?: ReactNode
}

const variants = {
  primary:
    'text-white bg-[linear-gradient(180deg,#8b68ff_0%,#6d4aff_55%,#5b38f2_100%)] border border-white/40 shadow-[0_10px_26px_-6px_rgba(109,74,255,0.68),inset_0_1.5px_0_rgba(255,255,255,0.68),inset_0_-2px_4px_rgba(34,211,238,0.22)] hover:brightness-110 focus-visible:ring-cyan-300',
  aqua:
    'text-[#051b26] font-semibold bg-[linear-gradient(180deg,#74f2ec_0%,#34d8d8_55%,#16b8c4_100%)] border border-white/60 shadow-[0_10px_24px_-6px_rgba(34,211,238,0.52),inset_0_1.5px_0_rgba(255,255,255,0.82)] hover:brightness-105 focus-visible:ring-white',
  secondary:
    'text-white bg-white/15 hover:bg-white/25 border border-white/30 shadow-[0_8px_20px_-8px_rgba(3,6,20,0.55),inset_0_1px_0_rgba(255,255,255,0.45)] focus-visible:ring-cyan-300',
  ghost:
    'text-slate-100 bg-transparent hover:bg-white/14 border border-transparent hover:border-white/20 focus-visible:ring-cyan-300',
  danger:
    'text-white bg-[linear-gradient(180deg,#fb7185_0%,#e11d48_100%)] border border-rose-200/45 shadow-[0_10px_24px_-6px_rgba(225,29,72,0.58),inset_0_1.5px_0_rgba(255,255,255,0.55)] hover:brightness-110 focus-visible:ring-rose-300',
}

const sizes = {
  sm: 'py-2 px-4 text-xs sm:text-sm min-h-[38px]',
  md: 'py-2.5 px-5 text-sm min-h-[42px]',
  lg: 'py-3 px-6 text-base min-h-[46px]',
}

export default function Button({
  type = 'button',
  variant = 'primary',
  size = 'md',
  children,
  icon,
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`
        group inline-flex items-center justify-center gap-2 font-medium rounded-full
        tc-btn-interactive
        focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a1026]
        disabled:opacity-50 disabled:cursor-not-allowed
        ${variants[variant]} ${sizes[size]} ${className}
      `}
      {...props}
    >
      {icon && <span className="shrink-0 tc-icon-interactive">{icon}</span>}
      {children}
    </button>
  )
}

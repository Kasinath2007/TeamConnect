import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
  padding?: 'none' | 'sm' | 'md' | 'lg'
  hover?: boolean
  variant?: 'default' | 'iridescent'
}

const paddings = {
  none: '',
  sm: 'p-4',
  md: 'p-5 md:p-6',
  lg: 'p-6 md:p-8',
}

export default function Card({
  children,
  padding = 'md',
  hover = false,
  variant = 'default',
  className = '',
  ...props
}: CardProps) {
  return (
    <div
      className={`
        ${variant === 'iridescent' ? 'glass-surface-iridescent' : 'glass-surface'} rounded-3xl
        ${hover ? 'glass-surface-hover cursor-pointer' : 'transition-shadow duration-200'}
        ${paddings[padding]} ${className}
      `}
      {...props}
    >
      {children}
    </div>
  )
}

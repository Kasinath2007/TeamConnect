import { useTheme } from '../../hooks/useTheme'

interface PasswordStrengthMeterProps {
  password: string
  forceDark?: boolean
}

function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4
  label: string
} {
  if (!password) {
    return { score: 0, label: 'Enter a password' }
  }

  let points = 0
  if (password.length >= 6) points += 1
  if (password.length >= 8) points += 1
  if ((/[a-z]/.test(password) && /[A-Z]/.test(password)) || /\d/.test(password)) {
    points += 1
  }
  if (
    (/[^A-Za-z0-9]/.test(password) && /\d/.test(password) && password.length >= 8) ||
    password.length >= 12
  ) {
    points += 1
  }

  const score = Math.max(1, Math.min(4, points)) as 1 | 2 | 3 | 4
  const labels: Record<1 | 2 | 3 | 4, string> = {
    1: 'Weak',
    2: 'Medium',
    3: 'Strong',
    4: 'Very Strong',
  }
  return { score, label: labels[score] }
}

const SEGMENT_COLORS: Record<1 | 2 | 3 | 4, string> = {
  1: 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.55)]',
  2: 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.55)]',
  3: 'bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.55)]',
  4: 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.55)]',
}

const LABEL_COLORS_DARK: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'text-slate-300',
  1: 'text-rose-300',
  2: 'text-amber-300',
  3: 'text-cyan-200',
  4: 'text-emerald-300',
}

const LABEL_COLORS_LIGHT: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'text-[#405477]',
  1: 'text-rose-700',
  2: 'text-amber-700',
  3: 'text-sky-700',
  4: 'text-emerald-700',
}

/**
 * Four-segment dynamic password strength indicator for Member Registration and Change Password forms.
 */
export default function PasswordStrengthMeter({
  password,
  forceDark = false,
}: PasswordStrengthMeterProps) {
  const { theme } = useTheme()
  const isLight = !forceDark && theme === 'light'
  const { score, label } = evaluatePasswordStrength(password)
  const labelColor = isLight ? LABEL_COLORS_LIGHT[score] : LABEL_COLORS_DARK[score]

  return (
    <div className="mt-2 space-y-1.5" aria-live="polite">
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((segment) => {
          const active = score >= segment
          return (
            <span
              key={segment}
              className={`h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                active
                  ? SEGMENT_COLORS[score as 1 | 2 | 3 | 4]
                  : isLight
                  ? 'bg-[#A9CCFF]/45'
                  : 'bg-white/15'
              }`}
            />
          )
        })}
      </div>
      <div className="flex items-center justify-between text-[11px]">
        <span className={isLight ? 'text-[#405477]' : 'text-slate-300'}>Password strength</span>
        <span className={`font-semibold ${labelColor}`}>{label}</span>
      </div>
    </div>
  )
}

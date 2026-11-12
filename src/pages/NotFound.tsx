import { Home } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui'

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <div className="glass-surface rounded-3xl p-8 sm:p-10 max-w-md w-full">
        <h1 className="text-7xl font-extrabold text-white/30 mb-3 tracking-tight">404</h1>
        <h2 className="text-2xl font-semibold text-white mb-2">Page Not Found</h2>
        <p className="text-slate-200 mb-7 text-sm">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <Link to="/">
          <Button icon={<Home className="w-4 h-4" />}>Back to Dashboard</Button>
        </Link>
      </div>
    </div>
  )
}

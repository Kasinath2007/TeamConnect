import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Clock, LogOut, ShieldAlert } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { getDashboardPath, type UserRole } from '../../types/auth'
import { Badge, Button } from '../ui'
import { WireCubeLoader } from '../animations'

interface ProtectedRouteProps {
  allowedRoles?: UserRole[]
}

/** Guards routes behind Supabase authentication, approval status, and role restrictions. */
export default function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, profile, role, loading, signOut } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <WireCubeLoader
        size="fullscreen"
        label="Loading your workspace..."
        sublabel="Verifying credentials & initializing real-time connection"
      />
    )
  }

  if (!user || !role) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (role === 'member' && profile && profile.approval_status !== 'approved') {
    const isPending = profile.approval_status === 'pending'
    return (
      <div className="min-h-screen liquid-canvas relative overflow-hidden flex items-center justify-center p-4 text-white">
        <div className="w-full max-w-md glass-surface rounded-3xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-white/14 border border-white/25 flex items-center justify-center text-cyan-200">
            {isPending ? <Clock className="w-7 h-7" /> : <ShieldAlert className="w-7 h-7 text-rose-300" />}
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-xl font-bold text-white">
                {isPending ? 'Account Pending Approval' : 'Account Access Restricted'}
              </h1>
            </div>
            <div className="flex items-center justify-center gap-2">
              <Badge variant="info">{profile.member_id}</Badge>
              <Badge variant={isPending ? 'warning' : 'danger'}>
                {profile.approval_status}
              </Badge>
            </div>
            <p className="text-sm text-slate-200 pt-1">
              {isPending
                ? 'Your registration has been received. Please contact an administrator if your account remains pending.'
                : `Your account is currently marked as "${profile.approval_status}". Please contact an administrator for assistance.`}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            icon={<LogOut className="w-4 h-4" />}
            onClick={() => void signOut()}
          >
            Sign out
          </Button>
        </div>
      </div>
    )
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getDashboardPath(role)} replace />
  }

  if (profile?.must_change_password && location.pathname !== '/reset-password') {
    return <Navigate to="/reset-password" replace state={{ forced: true, from: location }} />
  }

  return <Outlet />
}

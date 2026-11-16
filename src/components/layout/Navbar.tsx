import { useRef, useState, type FormEvent } from 'react'
import { Bell, LogOut, Menu, Moon, Search, Sun } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { useNotifications } from '../../hooks/useNotifications'
import { getDashboardPath, getUserDisplayName } from '../../types/auth'
import { Avatar, BrandLogo } from '../ui'
import NotificationDropdown from './NotificationDropdown'

interface NavbarProps {
  onMenuToggle: () => void
}

export default function Navbar({ onMenuToggle }: NavbarProps) {
  const { user, profile, avatarUrl, role, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { totalUnreadCount } = useNotifications()
  const navigate = useNavigate()
  const [searchQuery, setSearchQuery] = useState('')
  const [notifOpen, setNotifOpen] = useState(false)
  const bellButtonRef = useRef<HTMLButtonElement | null>(null)

  const displayName =
    profile?.full_name?.trim() ||
    profile?.display_name?.trim() ||
    getUserDisplayName(user?.email, user?.user_metadata?.full_name)

  const dashboardPath = role ? getDashboardPath(role) : '/'

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = searchQuery.trim()
    navigate(trimmed ? `/members?q=${encodeURIComponent(trimmed)}` : '/members')
  }

  async function handleLogout() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <header className="fixed top-3 left-3 right-3 z-30 glass-nav h-16 rounded-full md:rounded-[24px]">
      <div className="flex items-center justify-between h-full px-3 sm:px-5 gap-3">
        {/* Left section */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onMenuToggle}
            className="group min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/15 md:hidden tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
            aria-label="Toggle menu"
          >
            <Menu className="w-5 h-5 text-white tc-icon-interactive" />
          </button>
          <Link to={dashboardPath} className="flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 rounded-xl px-1">
            <BrandLogo
              variant="dark"
              maxSize={40}
              titleClassName="text-base sm:text-lg font-bold text-white tracking-tight hidden sm:block"
            />
          </Link>
        </div>

        {/* Floating Capsule Search Pill */}
        <form onSubmit={handleSearchSubmit} className="hidden md:flex flex-1 max-w-md mx-4">
          <div className="relative w-full rounded-full p-1 bg-white/10 border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] flex items-center">
            <Search className="w-4 h-4 text-slate-200 ml-3 shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search members by name or Member ID"
              placeholder="Search members or ID (e.g., TC001)..."
              className="w-full bg-transparent px-3 py-1.5 text-sm text-white placeholder-slate-300 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Run member search"
              className="group w-8 h-8 rounded-full bg-gradient-to-b from-violet-400 to-indigo-600 text-white flex items-center justify-center border border-white/40 shadow-[0_4px_14px_rgba(124,77,255,0.55)] hover:brightness-110 tc-btn-interactive shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <Search className="w-3.5 h-3.5 tc-icon-interactive" />
            </button>
          </div>
        </form>

        {/* Right section */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-300" />
            ) : (
              <Moon className="w-4 h-4 text-cyan-200" />
            )}
          </button>

          {/* Notification Center */}
          <div className="relative">
            <button
              ref={bellButtonRef}
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              title="Notifications"
              className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
            >
              <Bell className="w-4 h-4" />
              {totalUnreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border border-[#0b1026] shadow">
                  {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                </span>
              )}
            </button>

            <NotificationDropdown
              isOpen={notifOpen}
              onClose={() => setNotifOpen(false)}
              anchorRef={bellButtonRef}
            />
          </div>

          <Link
            to={user ? `/members/${user.id}` : dashboardPath}
            className="group flex items-center gap-2.5 px-2.5 py-1 rounded-full hover:bg-white/15 border border-transparent hover:border-white/25 tc-nav-pressable focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
            title="My Profile"
          >
            <Avatar
              name={displayName}
              src={avatarUrl ?? undefined}
              size="sm"
              status="online"
            />
            <div className="hidden sm:block text-left">
              <p className="text-sm font-semibold text-white max-w-[140px] truncate leading-tight">
                {displayName}
              </p>
              <p className="text-[11px] text-slate-200 leading-tight">
                {profile?.member_id ? `${profile.member_id} • ` : ''}
                <span className="capitalize">{role ?? 'member'}</span>
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="group min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium text-slate-100 bg-white/10 hover:bg-rose-500/30 border border-white/20 hover:border-rose-300/50 tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
            aria-label="Logout"
            title="Logout"
          >
            <LogOut className="w-4 h-4 tc-icon-interactive" />
            <span className="hidden lg:inline">Logout</span>
          </button>
        </div>
      </div>
    </header>
  )
}

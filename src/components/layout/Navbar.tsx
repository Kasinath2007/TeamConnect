import { useRef, useState } from 'react'
import { Bell, LogOut, Menu, Moon, Sun } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { useNotifications } from '../../hooks/useNotifications'
import { getDashboardPath, getUserDisplayName } from '../../types/auth'
import { Avatar, BrandLogo } from '../ui'
import NotificationDropdown from './NotificationDropdown'
import GlobalSearch from './GlobalSearch'

interface NavbarProps {
  onMenuToggle: () => void
}

export default function Navbar({ onMenuToggle }: NavbarProps) {
  const { user, profile, avatarUrl, role, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { totalUnreadCount } = useNotifications()
  const navigate = useNavigate()
  const [notifOpen, setNotifOpen] = useState(false)
  const bellButtonRef = useRef<HTMLButtonElement | null>(null)

  const displayName =
    profile?.full_name?.trim() ||
    profile?.display_name?.trim() ||
    getUserDisplayName(user?.email, user?.user_metadata?.full_name)

  const dashboardPath = role ? getDashboardPath(role) : '/'

  async function handleLogout() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <header className="tc-print-hide fixed top-3 left-3 right-3 z-30 glass-nav h-16 rounded-full md:rounded-[24px]">
      <div className="flex items-center justify-between h-full px-3 sm:px-5 gap-2 sm:gap-4">
        {/* Left section */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onMenuToggle}
            className={`group h-10 w-10 flex items-center justify-center rounded-full md:hidden tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              theme === 'light'
                ? 'hover:bg-sky-300/45 text-slate-900'
                : 'hover:bg-white/15 text-white'
            }`}
            aria-label="Toggle menu"
          >
            <Menu className="w-5 h-5 tc-icon-interactive" />
          </button>
          <Link
            to={dashboardPath}
            className="flex items-center h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-xl px-1"
          >
            <BrandLogo
              variant={theme === 'light' ? 'light' : 'dark'}
              maxSize={38}
              titleClassName={`text-base sm:text-lg font-bold tracking-tight hidden sm:block ${
                theme === 'light' ? 'text-slate-900' : 'text-white'
              }`}
            />
          </Link>
        </div>

        {/* Centered Floating Capsule Global Search */}
        <div className="hidden md:flex flex-1 justify-center min-w-0 px-2">
          <GlobalSearch />
        </div>

        {/* Right section */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Clean Pill Theme Toggle (Light: blue/lavender/pink glass, Dark: navy/purple/cyan glass) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className={`relative inline-flex items-center h-9 w-16 shrink-0 rounded-full p-1 border transition-all duration-300 tc-liquid-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              theme === 'dark'
                ? 'bg-gradient-to-r from-slate-900/95 via-indigo-950/95 to-cyan-950/90 border-cyan-400/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45),0_4px_14px_-4px_rgba(124,77,255,0.45)]'
                : 'bg-[linear-gradient(90deg,#B9DCFF_0%,#DCD5FF_52%,#F6D5ED_100%)] border-[#A9CCFF] shadow-[inset_0_1px_2px_rgba(23,37,84,0.1),0_4px_12px_-4px_rgba(233,169,213,0.45)]'
            }`}
          >
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] shadow-md ${
                theme === 'dark'
                  ? 'translate-x-7 bg-gradient-to-br from-indigo-900 via-slate-800 to-cyan-900 border border-cyan-300/55 text-cyan-200'
                  : 'translate-x-0 bg-gradient-to-br from-[#D5E9FF] to-[#E9A9D5] border border-[#EAB5DC] text-[#172554]'
              }`}
            >
              {theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5" />
              ) : (
                <Sun className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {/* Notification Center */}
          <div className="relative flex items-center">
            <button
              ref={bellButtonRef}
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              title="Notifications"
              className={`relative h-10 w-10 flex items-center justify-center rounded-full border tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                theme === 'light'
                  ? 'bg-sky-200/55 hover:bg-sky-300/65 border-sky-400/50 text-slate-900'
                  : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
              }`}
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
            className={`group h-10 flex items-center gap-2.5 px-2.5 rounded-full border border-transparent tc-nav-pressable focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              theme === 'light'
                ? 'hover:bg-sky-200/60 hover:border-sky-400/50'
                : 'hover:bg-white/15 hover:border-white/25'
            }`}
            title="My Profile"
          >
            <Avatar
              name={displayName}
              src={avatarUrl ?? undefined}
              size="sm"
              status="online"
            />
            <div className="hidden sm:block text-left">
              <p
                className={`text-sm font-semibold max-w-[140px] truncate leading-tight ${
                  theme === 'light' ? 'text-slate-900' : 'text-white'
                }`}
              >
                {displayName}
              </p>
              <p
                className={`text-[11px] leading-tight ${
                  theme === 'light' ? 'text-slate-700' : 'text-slate-200'
                }`}
              >
                {profile?.member_id ? `${profile.member_id} • ` : ''}
                <span className="capitalize">{role ?? 'member'}</span>
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className={`group h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-full text-sm font-medium border tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              theme === 'light'
                ? 'text-slate-900 bg-sky-200/55 hover:bg-rose-500/20 border-sky-400/50 hover:border-rose-400/60'
                : 'text-slate-100 bg-white/10 hover:bg-rose-500/30 border-white/20 hover:border-rose-300/50'
            }`}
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

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Bell, CheckCheck, LogOut, Menu, MessageCircle, Moon, Search, Settings, Sun } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { useNotifications } from '../../hooks/useNotifications'
import { getDashboardPath, getUserDisplayName } from '../../types/auth'
import { Avatar, BrandLogo } from '../ui'

interface NavbarProps {
  onMenuToggle: () => void
}

export default function Navbar({ onMenuToggle }: NavbarProps) {
  const { user, profile, avatarUrl, role, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const {
    notifications,
    unreadPrivateCount,
    totalUnreadCount,
    preferences,
    updatePreferences,
    markRead,
    markAllRead,
  } = useNotifications()
  const navigate = useNavigate()
  const [searchQuery, setSearchQuery] = useState('')
  const [notifOpen, setNotifOpen] = useState(false)
  const [showPrefs, setShowPrefs] = useState(false)
  const notifRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!notifOpen) return
    const onDocClick = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [notifOpen])

  const displayName =
    profile?.full_name?.trim() ||
    profile?.display_name?.trim() ||
    getUserDisplayName(user?.email, user?.user_metadata?.full_name)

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
          <Link to={getDashboardPath(role)} className="flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 rounded-xl px-1">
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
          <div ref={notifRef} className="relative">
            <button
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

            {notifOpen && (
              <div className="absolute right-0 mt-2.5 w-80 sm:w-96 glass-navy rounded-3xl p-4 border border-white/25 shadow-2xl z-50 animate-modal-in">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/15">
                  <div>
                    <p className="text-sm font-semibold text-white">Notifications</p>
                    <p className="text-[11px] text-slate-300">
                      {totalUnreadCount} unread alert{totalUnreadCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowPrefs((s) => !s)}
                      title="Notification preferences"
                      className="p-1.5 rounded-full hover:bg-white/15 text-slate-200 hover:text-white"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                    {notifications.some((n) => !n.is_read) && (
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        className="text-xs text-cyan-200 hover:text-white inline-flex items-center gap-1 px-2 py-1 rounded-full hover:bg-white/10"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Read all
                      </button>
                    )}
                  </div>
                </div>

                {showPrefs && (
                  <div className="my-2.5 p-3 rounded-2xl bg-white/10 border border-white/15 space-y-2 text-xs text-slate-100">
                    <p className="font-semibold text-white">Popup Preferences</p>
                    {(
                      [
                        ['group_messages', 'Group Chat popups'],
                        ['private_messages', 'Private Message popups'],
                        ['event_reminders', 'Event Reminder alerts'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center justify-between gap-2 cursor-pointer">
                        <span>{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(preferences[key])}
                          onChange={(e) =>
                            void updatePreferences({
                              ...preferences,
                              [key]: e.target.checked,
                            })
                          }
                          className="accent-cyan-400"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {unreadPrivateCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false)
                      navigate('/chat?tab=dm')
                    }}
                    className="w-full mt-2.5 p-2.5 rounded-2xl bg-cyan-500/15 border border-cyan-300/35 text-left flex items-center justify-between gap-2 hover:bg-cyan-500/25 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-cyan-100">
                      <MessageCircle className="w-4 h-4 text-cyan-300" />
                      {unreadPrivateCount} unread private message{unreadPrivateCount === 1 ? '' : 's'}
                    </span>
                    <span className="text-[11px] font-semibold text-cyan-200">Open Chat</span>
                  </button>
                )}

                <div className="mt-2.5 max-h-72 overflow-y-auto space-y-2">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-300 text-center py-6">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.slice(0, 15).map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => {
                          void markRead(notif.id)
                          setNotifOpen(false)
                          if (notif.link_path) {
                            navigate(notif.link_path)
                          }
                        }}
                        className={`w-full text-left p-2.5 rounded-2xl border transition-colors ${
                          notif.is_read
                            ? 'bg-white/5 border-white/10 text-slate-300'
                            : 'bg-white/15 border-cyan-300/35 text-white'
                        } hover:bg-white/20`}
                      >
                        <p className="text-xs font-semibold truncate">{notif.title}</p>
                        <p className="text-[11px] text-slate-200 line-clamp-2 mt-0.5">{notif.body}</p>
                        <p className="text-[10px] text-slate-400 mt-1">
                          {new Date(notif.created_at).toLocaleString()}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <Link
            to={user ? `/members/${user.id}` : getDashboardPath(role)}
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

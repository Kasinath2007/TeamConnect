import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  UsersRound,
  FolderKanban,
  Shield,
  MessageSquare,
  CalendarDays,
  Video,
  Info,
  Lock,
  Settings2,
  X,
  Menu,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { useSlidingIndicator } from '../../hooks/useSlidingIndicator'
import { getDashboardPath, getUserDisplayName } from '../../types/auth'
import { Avatar, BrandLogo } from '../ui'

interface SidebarProps {
  isOpen: boolean
  onOpen: () => void
  onClose: () => void
}

export default function Sidebar({ isOpen, onOpen, onClose }: SidebarProps) {
  const { user, profile, avatarUrl, role } = useAuth()
  const { theme } = useTheme()
  const isLight = theme === 'light'
  const location = useLocation()
  const desktopNav = useSlidingIndicator(`${location.pathname}:${isOpen}`)
  const mobileDock = useSlidingIndicator(location.pathname)

  const dashboardPath = role ? getDashboardPath(role) : '/'
  const isAdmin = role === 'admin'
  const displayName =
    profile?.full_name?.trim() ||
    profile?.display_name?.trim() ||
    getUserDisplayName(user?.email, user?.user_metadata?.full_name)
  const roleLabel = isAdmin ? 'Admin' : 'Member'

  const navItems = [
    { to: dashboardPath, icon: LayoutDashboard, label: 'Dashboard' },
    ...(isAdmin
      ? [
          { to: '/admin/control', icon: Settings2, label: 'Admin Control' },
          { to: '/admin/private-audit', icon: Lock, label: 'Private Audit' },
        ]
      : []),
    { to: '/members', icon: Users, label: 'Members' },
    { to: '/teams', icon: UsersRound, label: 'Teams' },
    { to: '/projects', icon: FolderKanban, label: 'Projects' },
    { to: '/roles', icon: Shield, label: 'Roles' },
    { to: '/events', icon: CalendarDays, label: 'Events' },
    { to: '/meetings', icon: Video, label: 'Meetings' },
    { to: '/chat', icon: MessageSquare, label: 'Group Chat' },
    { to: '/about', icon: Info, label: 'About Us' },
  ]

  const handleNavClick = () => {
    if (isOpen) {
      onClose()
    }
  }

  const mobileDockItems = isAdmin
    ? [
        { to: dashboardPath, icon: LayoutDashboard, label: 'Home' },
        { to: '/admin/control', icon: Settings2, label: 'Control' },
        { to: '/teams', icon: UsersRound, label: 'Teams' },
        { to: '/chat', icon: MessageSquare, label: 'Chat' },
      ]
    : [
        { to: dashboardPath, icon: LayoutDashboard, label: 'Home' },
        { to: '/members', icon: Users, label: 'Members' },
        { to: '/teams', icon: UsersRound, label: 'Teams' },
        { to: '/chat', icon: MessageSquare, label: 'Chat' },
      ]

  return (
    <>
      {/* Mobile drawer backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-[#050816]/65 backdrop-blur-sm z-40 md:hidden"
          onClick={onClose}
        />
      )}

      {/* Desktop Floating Glass Navigation Rail + Mobile Slide Drawer */}
      <aside
        aria-label="Primary navigation"
        className={`
          fixed top-3 left-3 bottom-3 md:top-[5.25rem] md:bottom-3 z-50 md:z-20
          w-60 glass-sidebar rounded-[28px]
          flex flex-col justify-between overflow-hidden
          transition-transform duration-300 ease-out motion-reduce:transition-none
          ${isOpen ? 'translate-x-0' : '-translate-x-[calc(100%+1.5rem)]'}
          md:translate-x-0
        `}
      >
        <div className="overflow-y-auto flex-1">
          {/* Brand strip + Mobile close */}
          <div
            className={`flex items-center justify-between px-4 pt-4 pb-3 border-b ${
              isLight ? 'border-sky-300/60' : 'border-white/15'
            }`}
          >
            <BrandLogo
              variant={isLight ? 'light' : 'dark'}
              maxSize={34}
              titleClassName={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}
            />
            <button
              type="button"
              onClick={onClose}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full md:hidden transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                isLight ? 'hover:bg-sky-200/60 text-slate-900' : 'hover:bg-white/15 text-white'
              }`}
              aria-label="Close navigation drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav ref={desktopNav.containerRef} className="relative px-3 py-4 space-y-1.5">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === dashboardPath}
                onClick={handleNavClick}
                className={({ isActive }) =>
                  `group relative z-10 tc-nav-pressable flex items-center gap-3 px-3.5 py-2.5 rounded-full text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    isActive
                      ? desktopNav.rect.visible
                        ? isLight
                          ? 'text-slate-950 font-semibold'
                          : 'text-white font-semibold'
                        : isLight
                        ? 'glass-active-lens text-slate-950 font-semibold'
                        : 'glass-active-lens text-white font-semibold'
                      : isLight
                      ? 'text-slate-800 hover:text-slate-950 hover:bg-sky-200/55'
                      : 'text-slate-100/90 hover:text-white hover:bg-white/[0.12]'
                  }`
                }
              >
                <item.icon className="w-5 h-5 shrink-0 tc-icon-interactive" />
                <span>{item.label}</span>
              </NavLink>
            ))}

            {desktopNav.rect.visible && (
              <span
                aria-hidden="true"
                className="tc-nav-indicator z-0"
                style={{
                  marginTop: 0,
                  width: desktopNav.rect.width,
                  height: desktopNav.rect.height,
                  transform: `translate3d(${desktopNav.rect.x}px, ${desktopNav.rect.y}px, 0)`,
                }}
              />
            )}
          </nav>
        </div>

        {/* User Footer Card */}
        <div
          className={`p-3.5 border-t ${
            isLight ? 'border-sky-300/60 bg-sky-200/35' : 'border-white/15 bg-white/[0.06]'
          }`}
        >
          <div className="flex items-center gap-3">
            <Avatar
              name={displayName}
              src={avatarUrl ?? undefined}
              size="sm"
              status="online"
            />
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {displayName}
              </p>
              <p className={`text-xs truncate ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                {profile?.member_id ? `${profile.member_id} • ` : ''}
                {roleLabel}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Floating Bottom Liquid Glass Pill Dock (Image 4 Reference) */}
      <nav
        aria-label="Mobile quick navigation"
        className="tc-print-hide fixed bottom-3 left-3 right-3 z-30 md:hidden glass-nav rounded-full px-2 py-1.5"
      >
        <div ref={mobileDock.containerRef} className="relative grid grid-cols-5 items-center gap-1">
          {mobileDock.rect.visible && (
            <span
              aria-hidden="true"
              className="tc-nav-indicator z-0"
              style={{
                width: mobileDock.rect.width,
                height: mobileDock.rect.height,
                transform: `translate3d(${mobileDock.rect.x}px, ${mobileDock.rect.y}px, 0)`,
              }}
            />
          )}
          {mobileDockItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === dashboardPath}
              onClick={handleNavClick}
              className={({ isActive }) =>
                `group relative z-10 tc-nav-pressable flex flex-col items-center justify-center py-1.5 px-1 rounded-full text-[11px] font-medium min-h-[44px] transition-all duration-200 ${
                  isActive
                    ? mobileDock.rect.visible
                      ? isLight
                        ? 'text-slate-950 font-semibold'
                        : 'text-white font-semibold'
                      : isLight
                      ? 'glass-active-lens text-slate-950 font-semibold'
                      : 'glass-active-lens text-white font-semibold'
                    : isLight
                    ? 'text-slate-800 hover:text-slate-950 hover:bg-sky-200/50'
                    : 'text-slate-100/85 hover:text-white hover:bg-white/10'
                }`
              }
            >
              <item.icon className="w-4 h-4 mb-0.5 shrink-0 tc-icon-interactive" />
              <span className="truncate max-w-full">{item.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => (isOpen ? onClose() : onOpen())}
            aria-label="Open all navigation links"
            className={`group relative z-10 tc-nav-pressable flex flex-col items-center justify-center py-1.5 px-1 rounded-full text-[11px] font-medium min-h-[44px] transition-all duration-200 ${
              isLight
                ? 'text-slate-800 hover:text-slate-950 hover:bg-sky-200/50'
                : 'text-slate-100/85 hover:text-white hover:bg-white/10'
            }`}
          >
            <Menu className="w-4 h-4 mb-0.5 shrink-0 tc-icon-interactive" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  )
}

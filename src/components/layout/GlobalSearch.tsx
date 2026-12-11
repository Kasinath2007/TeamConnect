import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FolderKanban, Loader2, Search, Shield, Users, UsersRound, Compass, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'

interface SearchResultItem {
  id: string
  category: 'Member' | 'Team' | 'Project' | 'Role' | 'Page'
  title: string
  subtitle?: string
  to: string
}

/**
 * Global search across RLS-permitted Teams, Projects, Members (public profile fields only),
 * Roles, and workspace pages. Never queries private_details, email, or phone.
 */
export default function GlobalSearch() {
  const { role } = useAuth()
  const { theme } = useTheme()
  const isLight = theme === 'light'
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<SearchResultItem[]>([])
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setResults([])
      setSearching(false)
      return
    }

    let cancelled = false
    const timer = window.setTimeout(async () => {
      setSearching(true)
      const likePattern = `%${trimmed.replace(/[%_]/g, '')}%`
      const lower = trimmed.toLowerCase()

      const quickPages: SearchResultItem[] = [
        { id: 'page-events', category: 'Page' as const, title: 'Events & Reminders', to: '/events' },
        { id: 'page-meetings', category: 'Page' as const, title: 'Video Meetings', to: '/meetings' },
        { id: 'page-chat', category: 'Page' as const, title: 'Group Chat', to: '/chat' },
        { id: 'page-about', category: 'Page' as const, title: 'About Us & FAQ', to: '/about' },
        ...(role === 'admin'
          ? [
              {
                id: 'page-admin-control',
                category: 'Page' as const,
                title: 'Admin Control Panel',
                to: '/admin/control',
              },
              {
                id: 'page-admin-audit',
                category: 'Page' as const,
                title: 'Private Audit',
                to: '/admin/private-audit',
              },
            ]
          : []),
      ].filter((p) => p.title.toLowerCase().includes(lower))

      try {
        const [membersRes, teamsRes, projectsRes, rolesRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, member_id, full_name, display_name, department')
            .eq('approval_status', 'approved')
            .or(`full_name.ilike.${likePattern},display_name.ilike.${likePattern},member_id.ilike.${likePattern},department.ilike.${likePattern}`)
            .limit(4),
          supabase
            .from('teams')
            .select('id, name, is_active')
            .ilike('name', likePattern)
            .limit(4),
          supabase
            .from('projects')
            .select('id, name, status')
            .ilike('name', likePattern)
            .limit(4),
          supabase
            .from('organizational_roles')
            .select('id, name')
            .ilike('name', likePattern)
            .limit(3),
        ])

        if (cancelled) return

        const merged: SearchResultItem[] = [
          ...(membersRes.data ?? []).map((m) => ({
            id: `m-${m.id}`,
            category: 'Member' as const,
            title: m.full_name || m.display_name || m.member_id,
            subtitle: m.department ? `${m.member_id} • ${m.department}` : m.member_id,
            to: `/members/${m.id}`,
          })),
          ...(teamsRes.data ?? []).map((t) => ({
            id: `t-${t.id}`,
            category: 'Team' as const,
            title: t.name,
            subtitle: t.is_active ? 'Active Team' : 'Inactive Team',
            to: `/teams/${t.id}`,
          })),
          ...(projectsRes.data ?? []).map((p) => ({
            id: `p-${p.id}`,
            category: 'Project' as const,
            title: p.name,
            subtitle: p.status ? `Status: ${p.status}` : undefined,
            to: `/projects/${p.id}`,
          })),
          ...(rolesRes.data ?? []).map((r) => ({
            id: `r-${r.id}`,
            category: 'Role' as const,
            title: r.name,
            subtitle: 'Organizational Role',
            to: `/roles/${r.id}`,
          })),
          ...quickPages,
        ]

        setResults(merged)
      } catch {
        if (!cancelled) setResults(quickPages)
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 220)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, role])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (results.length > 0) {
      navigate(results[0].to)
      setOpen(false)
      return
    }
    const trimmed = query.trim()
    navigate(trimmed ? `/members?q=${encodeURIComponent(trimmed)}` : '/members')
    setOpen(false)
  }

  function renderIcon(category: SearchResultItem['category']) {
    switch (category) {
      case 'Member':
        return <Users className="w-4 h-4 text-cyan-300 shrink-0" />
      case 'Team':
        return <UsersRound className="w-4 h-4 text-violet-300 shrink-0" />
      case 'Project':
        return <FolderKanban className="w-4 h-4 text-pink-300 shrink-0" />
      case 'Role':
        return <Shield className="w-4 h-4 text-amber-300 shrink-0" />
      case 'Page':
        return <Compass className="w-4 h-4 text-emerald-300 shrink-0" />
    }
  }

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <form onSubmit={handleSubmit} className="w-full">
        <div
          className={`relative w-full rounded-full p-1 tc-smoked-glass flex items-center transition-all duration-200 ${
            open || query.trim().length > 0
              ? 'border-cyan-400/65 shadow-[0_0_24px_-6px_rgba(34,211,238,0.45),inset_0_1px_0_rgba(255,255,255,0.28)]'
              : ''
          }`}
        >
          <Search
            className={`w-4 h-4 ml-3 shrink-0 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
            }}
            aria-label="Global search for members, teams, projects, and roles"
            placeholder="Search members, teams, projects..."
            className={`w-full bg-transparent px-3 py-1.5 text-sm focus:outline-none ${
              isLight ? 'text-slate-900 placeholder-slate-600' : 'text-white placeholder-slate-300'
            }`}
          />
          {open && query.trim().length >= 2 && !searching && (
            <span
              className={`tc-copy-bud shrink-0 mr-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                isLight
                  ? 'bg-emerald-500/20 border-emerald-600/40 text-emerald-900'
                  : 'bg-emerald-500/25 border-emerald-300/45 text-emerald-200'
              }`}
            >
              {results.length} found
            </span>
          )}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setResults([])
              }}
              aria-label="Clear search"
              className={`p-1 mr-1 rounded-full transition-colors tc-liquid-btn ${
                isLight
                  ? 'text-slate-700 hover:text-slate-950 hover:bg-sky-300/40'
                  : 'text-slate-300 hover:text-white hover:bg-white/15'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            aria-label="Run global search"
            className="group w-8 h-8 rounded-full bg-gradient-to-b from-violet-400 to-indigo-600 text-white flex items-center justify-center border border-white/40 shadow-[0_4px_14px_rgba(124,77,255,0.55)] hover:brightness-110 tc-btn-interactive tc-liquid-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {searching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5 tc-icon-interactive" />
            )}
          </button>
        </div>
      </form>

      {open && query.trim().length >= 2 && (
        <div
          role="listbox"
          aria-label="Search results"
          className="tc-copy-bud absolute top-[calc(100%+0.5rem)] left-0 right-0 tc-smoked-glass rounded-2xl p-2 shadow-2xl max-h-80 overflow-y-auto z-50 space-y-1"
        >
          {searching ? (
            <div className={`px-3 py-4 text-xs flex items-center gap-2 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
              <Loader2 className="w-4 h-4 animate-spin text-cyan-500" />
              <span>Searching workspace...</span>
            </div>
          ) : results.length === 0 ? (
            <div className={`px-3 py-4 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              No matching members, teams, projects, or roles found.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => {
                  navigate(item.to)
                  setOpen(false)
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  isLight ? 'hover:bg-sky-300/35' : 'hover:bg-white/15'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {renderIcon(item.category)}
                  <div className="min-w-0">
                    <p className={`text-xs font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {item.title}
                    </p>
                    {item.subtitle && (
                      <p className={`text-[11px] truncate ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {item.subtitle}
                      </p>
                    )}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
                    isLight
                      ? 'bg-sky-200/70 text-slate-900 border-sky-400/50'
                      : 'bg-white/10 text-slate-200 border-white/15'
                  }`}
                >
                  {item.category}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

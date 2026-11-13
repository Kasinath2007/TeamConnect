import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, MessageCircle, MessagesSquare, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { supabase } from '../../lib/supabase'
import { resolveAvatarMap } from '../../services/teamconnect'
import { Avatar } from '../ui'

interface UnreadSummary {
  totalCount: number
  chatType: 'Group Chat' | 'Private Chat'
  senderName: string
  senderAvatarUrl: string | null
  preview: string
  linkPath: string
  createdAt: string
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString)
    const now = new Date()
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000)
    if (diffSec < 60) return 'Just now'
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
  } catch {
    return 'Recent'
  }
}

export default function UnreadMessagesLoginModal() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [summary, setSummary] = useState<UnreadSummary | null>(null)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    if (!user?.id) return

    const storageKey = `tc_unread_login_popup_${user.id}`
    const alreadySeen = sessionStorage.getItem(storageKey)
    if (alreadySeen) return

    let isMounted = true

    async function checkUnread() {
      if (!user?.id) return
      try {
        // Query unread private messages
        const { data: privMsgs, error: privErr } = await supabase
          .from('private_messages')
          .select('id, sender_id, content, created_at')
          .eq('recipient_id', user.id)
          .eq('is_read', false)
          .order('created_at', { ascending: false })
          .limit(50)

        // Query unread group chat notifications
        const { data: groupNotifs, error: groupErr } = await supabase
          .from('in_app_notifications')
          .select('id, actor_id, title, body, link_path, created_at')
          .eq('user_id', user.id)
          .eq('is_read', false)
          .in('kind', ['group_chat', 'group_message'])
          .order('created_at', { ascending: false })
          .limit(50)

        if (!isMounted) return

        const unreadPriv = !privErr && privMsgs ? privMsgs : []
        const unreadGroup = !groupErr && groupNotifs ? groupNotifs : []
        const total = unreadPriv.length + unreadGroup.length

        if (total === 0) {
          // No unread messages, mark as evaluated for this session
          sessionStorage.setItem(storageKey, 'checked')
          return
        }

        // Determine which message is the latest
        const latestPriv = unreadPriv[0]
        const latestGroup = unreadGroup[0]

        let isPriv = true
        if (latestPriv && latestGroup) {
          const privTime = new Date(latestPriv.created_at).getTime()
          const groupTime = new Date(latestGroup.created_at).getTime()
          isPriv = privTime >= groupTime
        } else if (latestGroup) {
          isPriv = false
        }

        let senderId: string | null = null
        let preview = ''
        let linkPath = '/chat'
        let createdAt = new Date().toISOString()
        const chatType: 'Group Chat' | 'Private Chat' = isPriv ? 'Private Chat' : 'Group Chat'

        if (isPriv && latestPriv) {
          senderId = latestPriv.sender_id
          preview = latestPriv.content
          linkPath = `/chat?tab=dm&partner=${latestPriv.sender_id}`
          createdAt = latestPriv.created_at
        } else if (latestGroup) {
          senderId = latestGroup.actor_id ?? null
          preview = latestGroup.body
          linkPath = latestGroup.link_path || '/chat'
          createdAt = latestGroup.created_at
        }

        let senderName = 'Team Member'
        let senderAvatarUrl: string | null = null

        if (senderId) {
          const { data: prof } = await supabase
            .from('profiles')
            .select('member_id, full_name, display_name, avatar_url')
            .eq('id', senderId)
            .maybeSingle()

          if (prof) {
            senderName = prof.full_name || prof.display_name || prof.member_id || 'Team Member'
            if (prof.avatar_url) {
              try {
                const map = await resolveAvatarMap([prof.avatar_url])
                senderAvatarUrl = map.get(prof.avatar_url) ?? prof.avatar_url
              } catch {
                senderAvatarUrl = prof.avatar_url
              }
            }
          }
        }

        if (!isMounted) return

        setSummary({
          totalCount: total,
          chatType,
          senderName,
          senderAvatarUrl,
          preview: preview.slice(0, 150),
          linkPath,
          createdAt,
        })
        setIsOpen(true)
      } catch {
        // Non-fatal, do not block user
      }
    }

    // Small delay to allow initial dashboard render to settle smoothly
    const timer = window.setTimeout(() => {
      void checkUnread()
    }, 800)

    return () => {
      isMounted = false
      window.clearTimeout(timer)
    }
  }, [user?.id])

  const handleDismiss = () => {
    if (user?.id) {
      sessionStorage.setItem(`tc_unread_login_popup_${user.id}`, 'dismissed')
    }
    setIsOpen(false)
  }

  const handleOpenConversation = () => {
    if (user?.id) {
      sessionStorage.setItem(`tc_unread_login_popup_${user.id}`, 'opened')
    }
    setIsOpen(false)
    if (summary?.linkPath) {
      navigate(summary.linkPath)
    }
  }

  if (!isOpen || !summary) return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unread-modal-title"
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
      onClick={handleDismiss}
    >
      <div
        className="relative w-full max-w-md rounded-3xl p-6 sm:p-7 border border-violet-400/40 bg-gradient-to-b from-[#1b1748]/96 via-[#0e1236]/98 to-[#080b20]/99 text-white shadow-[0_32px_80px_rgba(0,0,0,0.92),0_0_50px_rgba(124,58,237,0.25)] backdrop-blur-2xl animate-modal-in flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/images/team-connect-logo.jpg"
              alt="Team Connect"
              className="w-10 h-10 rounded-full object-cover border border-violet-400/40 shadow-md bg-[#0e1232] shrink-0"
            />
            <div>
              <div className="flex items-center gap-2">
                <h2 id="unread-modal-title" className="text-base font-bold tracking-tight text-white">
                  Unread Messages
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white shadow-sm animate-pulse">
                  {summary.totalCount} {summary.totalCount === 1 ? 'new' : 'new'}
                </span>
              </div>
              <p className="text-xs text-violet-200/80">
                You have messages waiting since your last session
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss modal"
            className="p-1.5 rounded-full hover:bg-white/10 text-violet-300 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Message preview card */}
        <div className="rounded-2xl p-4 border border-violet-400/35 bg-gradient-to-br from-[#221c54]/85 via-[#181d48]/90 to-[#101538]/90 shadow-[0_6px_24px_rgba(124,58,237,0.18)]">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                  summary.chatType === 'Private Chat'
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/35'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                }`}
              >
                {summary.chatType === 'Private Chat' ? (
                  <MessageCircle className="w-3 h-3" />
                ) : (
                  <MessagesSquare className="w-3 h-3" />
                )}
                {summary.chatType}
              </span>
            </div>
            <span className="text-[10px] text-violet-300/70 tabular-nums">
              {formatRelativeTime(summary.createdAt)}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="shrink-0 mt-0.5">
              <Avatar
                name={summary.senderName}
                src={summary.senderAvatarUrl ?? undefined}
                size="md"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {summary.senderName}
              </p>
              <p className="text-xs text-slate-200 line-clamp-3 mt-1 leading-relaxed break-words">
                &ldquo;{summary.preview}&rdquo;
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleOpenConversation}
            className="w-full sm:flex-1 py-2.5 px-4 rounded-xl font-bold text-xs bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 text-white shadow-lg shadow-violet-500/30 hover:brightness-110 active:scale-[0.98] transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Open Conversation</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="w-full sm:w-auto py-2.5 px-4 rounded-xl font-semibold text-xs bg-white/10 hover:bg-white/15 text-slate-200 hover:text-white border border-white/15 transition-colors cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

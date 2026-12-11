import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, Lock, Users } from 'lucide-react'
import GroupChatPanel from '../components/chat/GroupChatPanel'
import PrivateChatPanel from '../components/chat/PrivateChatPanel'
import ChatBackupModal from '../components/chat/ChatBackupModal'
import { Button } from '../components/ui'
import { useNotifications } from '../hooks/useNotifications'
import { useTheme } from '../hooks/useTheme'

export default function GroupChat() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { unreadPrivateCount } = useNotifications()
  const { theme } = useTheme()
  const isLight = theme === 'light'
  const [backupModalOpen, setBackupModalOpen] = useState(false)

  const activeTab = searchParams.get('tab') === 'dm' || searchParams.has('dm') || searchParams.has('partner') ? 'dm' : 'group'
  const dmPeerId = searchParams.get('dm') || searchParams.get('partner')

  function switchTab(tab: 'group' | 'dm') {
    if (tab === 'group') {
      setSearchParams({})
    } else {
      const next = new URLSearchParams(searchParams)
      next.set('tab', 'dm')
      setSearchParams(next)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="section-title">
            {activeTab === 'dm' ? 'Private Messages' : 'All Members Group'}
          </h1>
          <p className="section-subtitle mt-1">
            {activeTab === 'dm'
              ? 'One-to-one private conversations with @MemberID mention support.'
              : 'Real-time group messaging across all approved Team Connect members and administrators. Type @MemberID to start a private chat.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
          <div
            className={`inline-flex rounded-xl p-1 border ${
              isLight ? 'bg-sky-100/80 border-sky-400/55' : 'bg-white/10 border-white/20'
            }`}
          >
            <button
              type="button"
              onClick={() => switchTab('group')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'group'
                  ? isLight
                    ? 'bg-gradient-to-r from-sky-500/25 to-pink-500/25 text-slate-950 border border-sky-500/60 shadow-sm'
                    : 'bg-sky-500/25 text-white border border-sky-300/40 shadow-sm'
                  : isLight
                  ? 'text-slate-700 hover:text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              All Members Group
            </button>
            <button
              type="button"
              onClick={() => switchTab('dm')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'dm'
                  ? isLight
                    ? 'bg-gradient-to-r from-sky-500/25 to-pink-500/25 text-slate-950 border border-sky-500/60 shadow-sm'
                    : 'bg-sky-500/25 text-white border border-sky-300/40 shadow-sm'
                  : isLight
                  ? 'text-slate-700 hover:text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Private Messages
              {unreadPrivateCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500 text-white tabular-nums">
                  {unreadPrivateCount > 99 ? '99+' : unreadPrivateCount}
                </span>
              )}
            </button>
          </div>

          <Button
            size="sm"
            variant="secondary"
            icon={<Archive className="w-3.5 h-3.5 text-cyan-300" />}
            onClick={() => setBackupModalOpen(true)}
            title="View, download, and restore 7-day chat backups"
          >
            Chat Backup
          </Button>
        </div>
      </div>

      {activeTab === 'dm' ? (
        <PrivateChatPanel initialPeerId={dmPeerId} />
      ) : (
        <GroupChatPanel />
      )}

      <ChatBackupModal
        isOpen={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
      />
    </div>
  )
}

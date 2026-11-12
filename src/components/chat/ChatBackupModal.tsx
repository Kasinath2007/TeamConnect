import { useCallback, useEffect, useState } from 'react'
import {
  Archive,
  CheckCircle2,
  Clock,
  Download,
  FolderArchive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import { Badge, Button, Modal, ToastBanner } from '../ui'
import { useAuth } from '../../hooks/useAuth'
import {
  adminRunChatBackup,
  fetchAvailableChatBackups,
  fetchUserChatBackup,
  restoreUserChatMessages,
  triggerChatBackupDownload,
} from '../../services/teamconnect'
import type { ChatBackupSummary } from '../../types/database'

interface ChatBackupModalProps {
  isOpen: boolean
  onClose: () => void
}

export default function ChatBackupModal({ isOpen, onClose }: ChatBackupModalProps) {
  const { role } = useAuth()
  const isAdmin = role === 'admin'

  const [backups, setBackups] = useState<ChatBackupSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [confirmRestoreBackup, setConfirmRestoreBackup] = useState<ChatBackupSummary | null>(null)
  const [runningManualBackup, setRunningManualBackup] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const loadBackups = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const list = await fetchAvailableChatBackups()
      setBackups(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chat backups.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isOpen) {
      void loadBackups()
      setSuccess(null)
      setError(null)
    }
  }, [isOpen, loadBackups])

  async function handleDownload(backup: ChatBackupSummary) {
    try {
      setDownloadingId(backup.id)
      setError(null)
      const exportData = await fetchUserChatBackup(backup.id)
      triggerChatBackupDownload(exportData)
      setSuccess(`Downloaded chat backup for ${backup.backup_date}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download backup.')
    } finally {
      setDownloadingId(null)
    }
  }

  async function handleConfirmRestore() {
    if (!confirmRestoreBackup) return
    try {
      setRestoringId(confirmRestoreBackup.id)
      setError(null)
      const res = await restoreUserChatMessages(confirmRestoreBackup.id, 'all')
      setSuccess(
        `Restoration completed for ${res.backup_date}: ${res.total_restored} missing messages restored (${res.group_messages_restored} group, ${res.private_messages_restored} private). No duplicates were created.`,
      )
      setConfirmRestoreBackup(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore backup.')
    } finally {
      setRestoringId(null)
    }
  }

  async function handleAdminManualBackup() {
    try {
      setRunningManualBackup(true)
      setError(null)
      const res = await adminRunChatBackup(true)
      setSuccess(
        res.skipped
          ? 'Backup for today is already up to date.'
          : `New chat backup snapshot created for ${res.backup_date}.`,
      )
      await loadBackups()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run manual backup.')
    } finally {
      setRunningManualBackup(false)
    }
  }

  const latestBackup = backups[0]

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Chat Backup & 7-Day History"
        subtitle="Automatic daily backups covering the latest 7 days. Download or restore conversations with strict privacy enforcement."
        footer={
          <div className="flex items-center justify-between w-full">
            <span className="text-xs text-slate-300">
              {backups.length} snapshot{backups.length === 1 ? '' : 's'} available (7-day retention)
            </span>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-sm">
          {error && <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />}
          {success && (
            <ToastBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
          )}

          {/* Status & Last Backup Info */}
          <div className="liquid-glass-card p-4 rounded-2xl border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-semibold text-white">Daily Automatic Backup</h4>
                  <p className="text-xs text-slate-300">
                    Runs every 24 hours at 02:00 UTC with a rolling 7-day retention window.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={latestBackup?.status === 'completed' ? 'success' : 'info'}>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse mr-1 inline-block" />
                  {latestBackup ? 'Active & Up to Date' : 'Scheduled'}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/10 text-xs text-slate-300">
              <div>
                <span className="text-slate-400 block">Last Successful Backup:</span>
                <span className="text-white font-medium">
                  {latestBackup?.completed_at
                    ? new Date(latestBackup.completed_at).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Today'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Backup Policy:</span>
                <span className="text-white font-medium">Automatic 7-Day Rolling Window</span>
              </div>
              <div>
                <span className="text-slate-400 block">Privacy Guarantee:</span>
                <span className="text-emerald-300 font-medium inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Participant-Only Access
                </span>
              </div>
            </div>

            {isAdmin && (
              <div className="pt-2 flex justify-end">
                <Button
                  size="sm"
                  variant="aqua"
                  icon={runningManualBackup ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FolderArchive className="w-3.5 h-3.5" />}
                  disabled={runningManualBackup}
                  onClick={() => void handleAdminManualBackup()}
                >
                  {runningManualBackup ? 'Backing up...' : 'Run Backup Now (Admin)'}
                </Button>
              </div>
            )}
          </div>

          {/* Backup Snapshots List */}
          <div>
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2.5">
              Available 7-Day Backups
            </h4>

            {loading ? (
              <div className="py-8 text-center text-slate-400 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-cyan-300" />
                Loading backup history...
              </div>
            ) : backups.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 liquid-glass-card rounded-2xl border border-white/10">
                No backup records found yet. Initial backup will run on schedule or via Admin manual trigger.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {backups.map((b) => (
                  <div
                    key={b.id}
                    className="liquid-glass-card p-3 rounded-xl border border-white/10 flex items-center justify-between gap-3 hover:border-white/20 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white tabular-nums">
                          {new Date(b.backup_date).toLocaleDateString([], {
                            weekday: 'short',
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        <Badge variant={b.backup_type === 'manual' ? 'warning' : 'default'}>
                          {b.backup_type}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-400 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          Expires in{' '}
                          {Math.max(
                            0,
                            Math.ceil(
                              (new Date(b.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
                            ),
                          )}{' '}
                          days
                        </span>
                        <span>•</span>
                        <span>
                          {b.total_group_messages} group / {b.total_private_messages} direct msgs
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Download className="w-3.5 h-3.5" />}
                        disabled={downloadingId === b.id}
                        onClick={() => void handleDownload(b)}
                        title="Download JSON copy of conversations"
                      >
                        {downloadingId === b.id ? 'Exporting...' : 'Download'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<RotateCcw className="w-3.5 h-3.5" />}
                        disabled={restoringId === b.id}
                        onClick={() => setConfirmRestoreBackup(b)}
                        title="Restore missing messages without duplication"
                      >
                        Restore
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Restore */}
      <Modal
        isOpen={Boolean(confirmRestoreBackup)}
        onClose={() => setConfirmRestoreBackup(null)}
        title="Confirm Chat Restoration"
        subtitle={`Restore conversation history from ${confirmRestoreBackup?.backup_date}?`}
        footer={
          <div className="flex justify-end gap-2.5">
            <Button
              variant="secondary"
              disabled={Boolean(restoringId)}
              onClick={() => setConfirmRestoreBackup(null)}
            >
              Cancel
            </Button>
            <Button
              variant="aqua"
              icon={restoringId ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              disabled={Boolean(restoringId)}
              onClick={() => void handleConfirmRestore()}
            >
              {restoringId ? 'Restoring...' : 'Confirm Restore'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm text-slate-200">
          <p>
            This action will safely restore any missing messages from the{' '}
            <strong className="text-white">{confirmRestoreBackup?.backup_date}</strong> snapshot into your active chat
            thread.
          </p>
          <div className="liquid-glass-card p-3 rounded-xl border border-cyan-400/20 text-xs text-cyan-200 space-y-1.5">
            <p className="font-semibold text-white flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Idempotent Guarantee
            </p>
            <p>
              Existing messages will not be modified or duplicated. Only messages that are absent from the active
              database will be restored.
            </p>
          </div>
        </div>
      </Modal>
    </>
  )
}

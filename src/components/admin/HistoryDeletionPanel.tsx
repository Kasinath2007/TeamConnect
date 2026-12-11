import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { Badge, Button, Modal } from '../ui'
import {
  adminDeleteHistory,
  fetchHistoryDeletionAudits,
  previewHistoryDeletion,
} from '../../services/teamconnect'
import type {
  HistoryCategory,
  HistoryDeletionAudit,
  HistoryDeletionScope,
} from '../../types/database'

interface HistoryDeleteModalState {
  mode: HistoryDeletionScope
  selectedIds?: string[]
  dateFrom?: string
  dateTo?: string
}

interface HistoryDeletionToolbarProps {
  historyCategory: HistoryCategory
  selectedIds: string[]
  totalCount: number
  onClearSelection: () => void
  onDeleted: (message: string) => void
  onError: (message: string) => void
}

function formatDateInputBoundary(dateStr: string, boundary: 'start' | 'end'): string {
  if (!dateStr) return ''
  return new Date(`${dateStr}T${boundary === 'start' ? '00:00:00.000' : '23:59:59.999'}`).toISOString()
}

export function HistoryDeletionToolbar({
  historyCategory,
  selectedIds,
  totalCount,
  onClearSelection,
  onDeleted,
  onError,
}: HistoryDeletionToolbarProps) {
  const categoryLabel =
    historyCategory === 'login_history' ? 'Login History' : 'Activity History'
  const expectedPhrase =
    historyCategory === 'login_history'
      ? 'CLEAR ALL LOGIN HISTORY'
      : 'CLEAR ALL ACTIVITY HISTORY'

  const [showDateCleaner, setShowDateCleaner] = useState(false)
  const [rangeFrom, setRangeFrom] = useState('')
  const [rangeTo, setRangeTo] = useState('')

  const [modalState, setModalState] = useState<HistoryDeleteModalState | null>(null)
  const [previewCount, setPreviewCount] = useState<number | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [reason, setReason] = useState('')
  const [confirmInput, setConfirmInput] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!modalState) return
    setReason('')
    setConfirmInput('')

    if (modalState.mode === 'selected') {
      setPreviewCount(modalState.selectedIds?.length ?? 0)
      setLoadingPreview(false)
      return
    }

    let cancelled = false
    setLoadingPreview(true)
    previewHistoryDeletion({
      historyCategory,
      mode: modalState.mode,
      dateFrom: modalState.dateFrom,
      dateTo: modalState.dateTo,
    })
      .then((count) => {
        if (!cancelled) setPreviewCount(count)
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewCount(null)
          onError(err instanceof Error ? err.message : 'Unable to preview record count.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false)
      })

    return () => {
      cancelled = true
    }
  }, [modalState, historyCategory, onError])

  const openSelectedDelete = () => {
    if (selectedIds.length === 0) return
    setModalState({ mode: 'selected', selectedIds })
  }

  const openDateRangeDelete = () => {
    if (!rangeFrom && !rangeTo) {
      onError('Select at least a start date or end date to delete by date range.')
      return
    }
    if (rangeFrom && rangeTo && rangeFrom > rangeTo) {
      onError('Start date cannot be later than end date.')
      return
    }
    setModalState({
      mode: 'date_range',
      dateFrom: rangeFrom ? formatDateInputBoundary(rangeFrom, 'start') : undefined,
      dateTo: rangeTo ? formatDateInputBoundary(rangeTo, 'end') : undefined,
    })
  }

  const openClearAll = () => {
    setModalState({ mode: 'clear_all' })
  }

  const [holdProgress, setHoldProgress] = useState(0)
  const [holdingClearAll, setHoldingClearAll] = useState(false)
  const holdRafRef = useRef<number | null>(null)

  const cancelHoldClearAll = () => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current)
      holdRafRef.current = null
    }
    setHoldingClearAll(false)
    setHoldProgress(0)
  }

  const startHoldClearAll = () => {
    if (totalCount === 0) return
    cancelHoldClearAll()
    setHoldingClearAll(true)
    const durationMs = 650
    const startAt = performance.now()
    const step = (now: number) => {
      const pct = Math.min(100, ((now - startAt) / durationMs) * 100)
      setHoldProgress(pct)
      if (pct >= 100) {
        holdRafRef.current = null
        setHoldingClearAll(false)
        setHoldProgress(0)
        openClearAll()
        return
      }
      holdRafRef.current = window.requestAnimationFrame(step)
    }
    holdRafRef.current = window.requestAnimationFrame(step)
  }

  useEffect(() => () => cancelHoldClearAll(), [])

  const handleConfirmDelete = async () => {
    if (!modalState) return
    if (
      modalState.mode === 'clear_all' &&
      confirmInput.trim().toUpperCase() !== expectedPhrase
    ) {
      onError(`Please type "${expectedPhrase}" to confirm clearing all records.`)
      return
    }

    setDeleting(true)
    try {
      const result = await adminDeleteHistory({
        historyCategory,
        mode: modalState.mode,
        ids: modalState.selectedIds,
        dateFrom: modalState.dateFrom,
        dateTo: modalState.dateTo,
        reason: reason.trim() || undefined,
        confirmPhrase:
          modalState.mode === 'clear_all' ? confirmInput.trim().toUpperCase() : undefined,
      })

      setModalState(null)
      setShowDateCleaner(false)
      setRangeFrom('')
      setRangeTo('')
      onClearSelection()
      onDeleted(
        `Deleted ${result.deletedCount} ${categoryLabel.toLowerCase()} record(s). Protected audit log recorded.`,
      )
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete history records.')
    } finally {
      setDeleting(false)
    }
  }

  const requiresPhrase = modalState?.mode === 'clear_all'
  const phraseMatches =
    !requiresPhrase || confirmInput.trim().toUpperCase() === expectedPhrase

  return (
    <>
      <div className="rounded-2xl border border-white/18 bg-white/[0.06] px-3.5 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={selectedIds.length > 0 ? 'info' : 'default'}>
              {selectedIds.length} selected
            </Badge>
            {selectedIds.length > 0 && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                  onClick={openSelectedDelete}
                >
                  Delete Selected ({selectedIds.length})
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={onClearSelection}>
                  Clear Selection
                </Button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<CalendarRange className="w-3.5 h-3.5" />}
              onClick={() => setShowDateCleaner((prev) => !prev)}
            >
              Delete by Date Range
            </Button>
            <button
              type="button"
              disabled={totalCount === 0}
              onPointerDown={startHoldClearAll}
              onPointerUp={cancelHoldClearAll}
              onPointerLeave={cancelHoldClearAll}
              onPointerCancel={cancelHoldClearAll}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  openClearAll()
                }
              }}
              aria-label={`Hold to clear all ${categoryLabel}`}
              title={`Hold to clear all ${categoryLabel} (opens confirmation dialog)`}
              className={`relative overflow-hidden inline-flex items-center justify-center gap-2 rounded-full py-2 px-4 text-xs sm:text-sm min-h-[38px] font-medium text-white tc-liquid-btn border border-rose-300/45 bg-[linear-gradient(180deg,rgba(127,29,29,0.72)_0%,rgba(69,10,10,0.84)_100%)] shadow-[0_10px_24px_-6px_rgba(225,29,72,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:opacity-50 disabled:cursor-not-allowed ${
                holdingClearAll && holdProgress > 30 ? 'tc-hold-tremor' : ''
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-[linear-gradient(90deg,rgba(244,63,94,0.85),rgba(225,29,72,0.95))] transition-none"
                style={{ width: `${holdProgress}%` }}
              />
              <Trash2 className="relative z-10 w-3.5 h-3.5 shrink-0" />
              <span className="relative z-10">
                {holdingClearAll
                  ? `Hold (${Math.round(holdProgress)}%)`
                  : `Hold to Clear All ${categoryLabel}`}
              </span>
            </button>
          </div>
        </div>

        {showDateCleaner && (
          <div className="pt-2 border-t border-white/15 flex flex-wrap items-end gap-2.5">
            <div>
              <label
                htmlFor={`${historyCategory}-del-from`}
                className="block text-[11px] font-medium text-slate-200 mb-1"
              >
                Delete From Date
              </label>
              <input
                id={`${historyCategory}-del-from`}
                type="date"
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
                className="input-field py-1.5 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor={`${historyCategory}-del-to`}
                className="block text-[11px] font-medium text-slate-200 mb-1"
              >
                Delete Until Date
              </label>
              <input
                id={`${historyCategory}-del-to`}
                type="date"
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
                className="input-field py-1.5 text-xs"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="danger"
              disabled={!rangeFrom && !rangeTo}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={openDateRangeDelete}
            >
              Preview &amp; Delete Range
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setShowDateCleaner(false)
                setRangeFrom('')
                setRangeTo('')
              }}
            >
              Close
            </Button>
          </div>
        )}
      </div>

      <Modal
        isOpen={Boolean(modalState)}
        onClose={() => !deleting && setModalState(null)}
        isSubmitting={deleting}
        title={
          modalState?.mode === 'clear_all'
            ? `Clear All ${categoryLabel}`
            : modalState?.mode === 'date_range'
              ? `Delete ${categoryLabel} by Date Range`
              : `Delete Selected ${categoryLabel}`
        }
        maxWidth="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={deleting}
              onClick={() => setModalState(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={
                deleting ||
                loadingPreview ||
                (previewCount !== null && previewCount === 0) ||
                !phraseMatches
              }
              icon={
                deleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )
              }
              onClick={() => void handleConfirmDelete()}
            >
              {deleting
                ? 'Deleting...'
                : previewCount !== null
                  ? `Permanently Delete (${previewCount})`
                  : 'Confirm Permanent Deletion'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-rose-300/40 bg-rose-500/18 p-3.5 flex items-start gap-2.5 text-xs text-rose-100 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-white">
                {loadingPreview ? (
                  'Calculating affected records...'
                ) : (
                  <>
                    Affected records:{' '}
                    <span className="font-mono text-rose-200">{previewCount ?? 0}</span>
                  </>
                )}
              </p>
              <p>
                Deleted history records cannot be recovered. A permanent, tamper-protected
                deletion audit entry will still be recorded for compliance.
              </p>
            </div>
          </div>

          {previewCount === 0 && !loadingPreview && (
            <p className="text-xs text-amber-200 bg-amber-500/15 border border-amber-300/35 rounded-xl px-3 py-2">
              No matching records were found for this filter.
            </p>
          )}

          <div>
            <label
              htmlFor={`${historyCategory}-delete-reason`}
              className="block text-sm font-medium text-slate-100 mb-1"
            >
              Deletion Reason (Optional)
            </label>
            <input
              id={`${historyCategory}-delete-reason`}
              type="text"
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Routine archive verification or test log cleanup"
              className="input-field"
            />
          </div>

          {requiresPhrase && (
            <div className="space-y-1.5 rounded-2xl border border-amber-300/35 bg-amber-500/10 p-3">
              <label
                htmlFor={`${historyCategory}-confirm-phrase`}
                className="block text-xs font-medium text-amber-100"
              >
                Type <span className="font-mono font-bold text-white">{expectedPhrase}</span> to
                authorize full table cleanup:
              </label>
              <input
                id={`${historyCategory}-confirm-phrase`}
                type="text"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder={expectedPhrase}
                className="input-field font-mono text-xs"
              />
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}

export function ProtectedDeletionAuditList({
  historyCategory,
  refreshSignal,
}: {
  historyCategory: HistoryCategory
  refreshSignal: number
}) {
  const [audits, setAudits] = useState<HistoryDeletionAudit[]>([])
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchHistoryDeletionAudits(historyCategory, 10)
      .then((rows) => {
        if (!cancelled) setAudits(rows)
      })
      .catch(() => {
        // Non-blocking audit panel
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [historyCategory, refreshSignal])

  return (
    <div className="rounded-2xl border border-cyan-300/25 bg-slate-950/35 px-3.5 py-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
          <span className="text-xs font-semibold text-white">
            Protected Deletion Audit Trail
          </span>
          <Badge variant="default">{audits.length}</Badge>
          <span className="text-[11px] text-slate-300 hidden sm:inline">
            Preserved independently even after Clear All
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-300 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-white/15 space-y-2 max-h-56 overflow-y-auto">
          {loading ? (
            <p className="text-xs text-slate-300">Loading deletion audit records...</p>
          ) : audits.length === 0 ? (
            <p className="text-xs text-slate-300">No manual deletions recorded yet.</p>
          ) : (
            audits.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-white">{entry.actor_name}</span>
                    {entry.actor_member_id && (
                      <Badge variant="info">
                        <span className="font-mono">{entry.actor_member_id}</span>
                      </Badge>
                    )}
                    <Badge variant="warning">
                      {entry.deletion_scope === 'clear_all'
                        ? 'Clear All'
                        : entry.deletion_scope === 'date_range'
                          ? 'Date Range'
                          : 'Selected Rows'}
                    </Badge>
                    <span className="text-rose-200 font-semibold">
                      {entry.deleted_count} deleted
                    </span>
                  </div>
                  {entry.reason && (
                    <p className="text-[11px] text-slate-300">Reason: {entry.reason}</p>
                  )}
                </div>
                <span className="text-[11px] text-slate-300 whitespace-nowrap">
                  {new Date(entry.created_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

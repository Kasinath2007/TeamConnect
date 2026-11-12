import { CalendarClock, Clock, ShieldAlert } from 'lucide-react'
import { Badge, Card } from '../ui'
import type { AuditCleanupJob } from '../../types/database'

interface CleanupStatusBannerProps {
  job: AuditCleanupJob | null
  fallbackMessage: string
}

const statusVariantMap: Record<
  AuditCleanupJob['status'],
  'info' | 'warning' | 'success' | 'danger'
> = {
  scheduled: 'info',
  running: 'warning',
  succeeded: 'success',
  failed: 'danger',
}

const statusLabelMap: Record<AuditCleanupJob['status'], string> = {
  scheduled: 'Scheduled',
  running: 'Running',
  succeeded: 'Active • Last Run Succeeded',
  failed: 'Attention Required',
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  return `${date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })} at ${date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })}`
}

/** Read-only Liquid Glass visibility banner for automated pg_cron audit cleanup schedules. */
export default function CleanupStatusBanner({
  job,
  fallbackMessage,
}: CleanupStatusBannerProps) {
  const status = job?.status ?? 'scheduled'
  const policyMessage = job?.policy_message || fallbackMessage

  return (
    <Card padding="sm" className="border-cyan-300/25">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-cyan-400/15 border border-cyan-300/30 flex items-center justify-center shrink-0">
            <CalendarClock className="w-4 h-4 text-cyan-200" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-xs sm:text-sm font-medium text-white">{policyMessage}</p>
              <Badge variant={statusVariantMap[status]}>{statusLabelMap[status]}</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-violet-200 shrink-0" />
                <span>
                  <strong className="text-white">Last cleanup:</strong>{' '}
                  {job?.last_run_at ? formatTimestamp(job.last_run_at) : 'Pending first scheduled run'}
                </span>
              </span>
              {job?.next_run_at && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-cyan-200 shrink-0" />
                  <span>
                    <strong className="text-white">Next scheduled:</strong>{' '}
                    {formatTimestamp(job.next_run_at)}
                  </span>
                </span>
              )}
              {job?.last_error && (
                <span className="inline-flex items-center gap-1 text-rose-200">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  {job.last_error}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </Card>
  )
}

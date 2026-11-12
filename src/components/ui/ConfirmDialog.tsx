import { AlertTriangle, Loader2 } from 'lucide-react'
import Modal from './Modal'
import Button from './Button'

interface ConfirmDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
  title: string
  recordLabel: string
  description: string
  confirmLabel?: string
  loading?: boolean
}

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  recordLabel,
  description,
  confirmLabel = 'Delete',
  loading = false,
}: ConfirmDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="md"
      isSubmitting={loading}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={loading}
            onClick={() => void onConfirm()}
            icon={loading ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
          >
            {loading ? 'Deleting...' : confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="p-4 rounded-2xl bg-rose-500/18 border border-rose-300/35 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-rose-200 shrink-0 mt-0.5" />
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-white">Target: {recordLabel}</p>
          <p className="text-rose-100">{description}</p>
        </div>
      </div>
    </Modal>
  )
}

import { useEffect, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { Link } from 'react-router'
import { apiClient } from '@/features/maps/api/runtimeApi'
import { signalRClient } from '@/features/maps/services/signalRClient'
import type { LibrarianNotificationEvent } from '@/features/operations/types'

type PatrolAlert = LibrarianNotificationEvent & {
  evidenceId?: string
  category?: string
  severity?: string
  pathId?: string
  endpointName?: string
  reportId?: string
}

function patrolAlertTitle(alert: PatrolAlert) {
  switch (alert.type) {
    case 'PATROL_PARTIAL': return 'Tuần tra hoàn tất một phần'
    case 'PATROL_FAILED': return 'Tuần tra thất bại'
    case 'PATROL_COMPLETED': return 'Tuần tra đã hoàn tất'
  }
  switch (alert.category) {
    case 'OBSTACLE': return 'Vật cản trên lộ trình'
    case 'FALLEN_BOOK': return 'Phát hiện sách bị đổ'
    default: return 'Phát hiện bất thường khi tuần tra'
  }
}

export default function LibrarianPatrolAlert() {
  const [alert, setAlert] = useState<PatrolAlert | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)

  useEffect(() => {
    void signalRClient.subscribeLibrarian()
    const unsubscribe = signalRClient.subscribe<PatrolAlert>('LibrarianNotification', (notification) => {
      if (!['PATROL_OBSERVATION_DETECTED', 'PATROL_PARTIAL', 'PATROL_COMPLETED', 'PATROL_FAILED'].includes(notification.type)) return
      setAlert(notification)
    })
    return () => {
      unsubscribe()
      void signalRClient.unsubscribeLibrarian()
    }
  }, [])

  useEffect(() => {
    setImageUrl(null)
    if (!alert?.jobId || !alert.evidenceId) return
    let active = true
    void apiClient.get<{ downloadUrl: string }>(`/workflow-data/patrol/evidence/${encodeURIComponent(alert.evidenceId)}/download-url`, {
      params: { jobId: alert.jobId },
    }).then((response) => { if (active) setImageUrl(response.data.downloadUrl) })
      .catch(() => { if (active) setImageUrl(null) })
    return () => { active = false }
  }, [alert?.jobId, alert?.evidenceId])

  if (!alert) return null

  return (
    <aside role="alert" className="fixed right-4 top-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] gap-3 border border-amber-300 bg-white p-4 shadow-xl">
      <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-semibold text-[#222631]">{patrolAlertTitle(alert)}</p>
        <p className="text-sm text-[#596174]">{alert.message}</p>
        {alert.endpointName && <p className="text-xs text-[#687386]">Endpoint: {alert.endpointName}</p>}
        {imageUrl && <img src={imageUrl} alt="Ảnh bằng chứng tuần tra" className="max-h-40 w-full object-cover" />}
        {alert.jobId && (
          <Link
            className="inline-block text-sm font-semibold text-primary underline"
            to={alert.reportId ? `/reports/patrol/${alert.reportId}` : '/reports'}
          >
            Mở báo cáo tuần tra
          </Link>
        )}
      </div>
      <button aria-label="Đóng cảnh báo" className="self-start text-[#89909d] hover:text-[#222631]" onClick={() => setAlert(null)}>
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </aside>
  )
}

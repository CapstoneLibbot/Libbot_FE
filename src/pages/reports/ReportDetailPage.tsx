import { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, FileBarChart, MapPin, RefreshCw } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import {
  InventoryReportView,
  PatrolReportView,
} from '@/features/reports/ReportDetailViews'
import { inventoryDetailResultStatus, reportApi, type InventoryReportDetail, type InventoryReportDetailItem, type PatrolReportDetail } from '@/lib/reportApi'

const panelClass = 'border border-[#d9dce5] bg-white'

function ReportDetailPage() {
  const navigate = useNavigate()
  const { reportType, reportId } = useParams<{ reportType: string; reportId: string }>()
  const [inventoryReport, setInventoryReport] = useState<InventoryReportDetail | null>(null)
  const [patrolReport, setPatrolReport] = useState<PatrolReportDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [updatingMisplaced, setUpdatingMisplaced] = useState(false)
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null)
  const [updateMessage, setUpdateMessage] = useState<{ text: string; isError: boolean } | null>(null)
  const [error, setError] = useState('')
  const validReportType = reportType === 'inventory' || reportType === 'patrol'
  const misplacedItems = inventoryReport?.details.filter((detail) =>
    inventoryDetailResultStatus(detail) === 'MISPLACED'
      && Boolean(detail.bookItemId)
      && Boolean(detail.detectedShelfLevelId),
  ) ?? []

  async function reviewInventoryDetailItems(
    decision: 'APPROVE' | 'REJECT',
    detailIds: string[],
  ) {
    if (!inventoryReport || detailIds.length === 0) return
    setUpdatingItemId(detailIds.length === 1 ? detailIds[0] : 'batch')
    setUpdateMessage(null)
    try {
      await reportApi.reviewInventoryItems(inventoryReport.jobId, {
        decision,
        detailIds,
      })
      const refreshed = await reportApi.getInventoryReport(inventoryReport.reportId)
      setInventoryReport(refreshed)
      setUpdateMessage({
        text:
          decision === 'APPROVE'
            ? `Đã duyệt ${detailIds.length} mục kiểm kê.`
            : `Đã từ chối ${detailIds.length} mục kiểm kê.`,
        isError: false,
      })
    } finally {
      setUpdatingItemId(null)
    }
  }

  async function updateMisplacedBookLocation(detail: InventoryReportDetailItem) {
    if (updatingMisplaced || updatingItemId) {
      throw new Error('Một yêu cầu khác đang được xử lý.')
    }
    await reviewInventoryDetailItems('APPROVE', [detail.id])
  }

  async function updateMisplacedBooks() {
    if (!inventoryReport || misplacedItems.length === 0 || updatingMisplaced || updatingItemId) return
    setUpdatingMisplaced(true)
    setUpdateMessage(null)
    try {
      await reportApi.reviewInventoryItems(inventoryReport.jobId, {
        decision: 'APPROVE',
        detailIds: misplacedItems.map((item) => item.id),
      })
      const refreshed = await reportApi.getInventoryReport(inventoryReport.reportId)
      setInventoryReport(refreshed)
      setUpdateMessage({
        text: `Đã duyệt cập nhật vị trí cho ${misplacedItems.length} cuốn sách.`,
        isError: false,
      })
    } catch (cause) {
      setUpdateMessage({
        text: cause instanceof Error ? cause.message : 'Không thể duyệt các mục kiểm kê.',
        isError: true,
      })
    } finally {
      setUpdatingMisplaced(false)
    }
  }

  useEffect(() => {
    let active = true
    setInventoryReport(null)
    setPatrolReport(null)
    setError('')

    if (!validReportType || !reportId) {
      setError('Không tìm thấy loại báo cáo hoặc mã báo cáo hợp lệ.')
      setLoading(false)
      return () => { active = false }
    }

    setLoading(true)
    const request = reportType === 'inventory'
      ? reportApi.getInventoryReport(reportId).then((result) => {
          if (active) setInventoryReport(result)
        })
      : reportApi.getPatrolReport(reportId).then(async (result) => {
          if (!active) return
          if ((!result.items || result.items.length === 0) && result.jobId) {
            try {
              const rich = await reportApi.getPatrolReportByJobId(result.jobId)
              if (active) {
                setPatrolReport({ ...result, ...rich })
                return
              }
            } catch {
              // Fallback to base patrol report if workflow-data endpoint is unavailable
            }
          }
          if (active) setPatrolReport(result)
        })

    void request
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Không thể tải chi tiết báo cáo.')
      })
      .finally(() => { if (active) setLoading(false) })

    return () => { active = false }
  }, [reportId, reportType, validReportType])

  return (
    <main className="min-h-full bg-[#f9f7fd] p-5 text-[#17181c] sm:p-8">
      <div className="mx-auto max-w-[1280px] space-y-5">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex h-9 items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Quay lại
        </button>

        <header className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
            <FileBarChart className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">
              {reportType === 'inventory' ? 'Chi tiết báo cáo kiểm kê' : 'Chi tiết báo cáo tuần tra'}
            </h1>
            <p className="mt-0.5 text-sm text-[#596174]">Mã báo cáo: {reportId}</p>
          </div>
        </header>

        {loading && (
          <section className={`${panelClass} flex items-center gap-2 px-5 py-8 text-sm text-[#596174]`} aria-live="polite">
            <RefreshCw className="h-4 w-4 animate-spin" /> Đang tải chi tiết báo cáo…
          </section>
        )}

        {error && <p role="alert" className="border border-[#efc7c4] bg-[#fff1f0] px-3 py-2 text-sm text-[#a12820]">{error}</p>}

        {updateMessage && (
          <p role={updateMessage.isError ? 'alert' : 'status'} className={`flex items-center gap-2 border px-3 py-2 text-sm ${updateMessage.isError ? 'border-[#efc7c4] bg-[#fff1f0] text-[#a12820]' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            {!updateMessage.isError && <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {updateMessage.text}
          </p>
        )}

        {inventoryReport && misplacedItems.length > 0 && (
          <section className={`${panelClass} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
            <div className="flex items-center gap-2 text-sm text-[#596174]">
              <MapPin className="h-4 w-4 text-rose-600" />
              <span>{misplacedItems.length} cuốn sách sai vị trí có thể cập nhật theo kệ đã kiểm kê.</span>
            </div>
            <button
              type="button"
              disabled={updatingMisplaced || Boolean(updatingItemId)}
              onClick={() => void updateMisplacedBooks()}
              className="inline-flex h-9 items-center gap-2 bg-primary px-3 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {updatingMisplaced || updatingItemId ? <RefreshCw className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
              {updatingMisplaced || updatingItemId ? 'Đang cập nhật…' : `Cập nhật vị trí (${misplacedItems.length})`}
            </button>
          </section>
        )}

        {inventoryReport && (
          <section className={`${panelClass} overflow-hidden`}>
            <InventoryReportView
              report={inventoryReport}
              onUpdateMisplacedItem={updateMisplacedBookLocation}
              isUpdatingMisplaced={updatingMisplaced || Boolean(updatingItemId)}
            />
          </section>
        )}
        {patrolReport && <section className={`${panelClass} overflow-hidden`}><PatrolReportView report={patrolReport} /></section>}
      </div>
    </main>
  )
}

export default ReportDetailPage

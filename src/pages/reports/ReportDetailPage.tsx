import { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, FileBarChart, MapPin, RefreshCw } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import {
  InventoryReportView,
  PatrolReportView,
} from '@/features/reports/ReportDetailViews'
import { inventoryDetailResultStatus, reportApi, type InventoryReportDetail, type InventoryReportDetailItem, type PatrolReportDetail } from '@/lib/reportApi'
import { bookItemApi } from '@/features/book-items/api/bookItemApi'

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

  function applyUpdatedMisplacedItems(updatedDetailIds: Set<string>) {
    setInventoryReport((current) => {
      if (!current) return current

      const newlyUpdated = current.details.filter((detail) =>
        updatedDetailIds.has(detail.id) && inventoryDetailResultStatus(detail) === 'MISPLACED',
      )
      if (newlyUpdated.length === 0) return current

      const newlyUpdatedIds = new Set(newlyUpdated.map((detail) => detail.id))
      return {
        ...current,
        totalAvailable: current.totalAvailable + newlyUpdatedIds.size,
        totalMisplaced: Math.max(0, current.totalMisplaced - newlyUpdatedIds.size),
        details: current.details.map((detail) => newlyUpdatedIds.has(detail.id)
          ? {
              ...detail,
              expectedShelfLevelId: detail.detectedShelfLevelId,
              expectedShelf: detail.detectedShelf,
              expectedLevelNumber: detail.detectedLevelNumber,
              result: { ...(typeof detail.result === 'object' && detail.result !== null ? detail.result : {}), status: 'AVAILABLE' },
            }
          : detail),
      }
    })
  }

  async function persistMisplacedBookLocation(detail: InventoryReportDetailItem, inventoryUpdatedAtUtc: string) {
    if (!detail.bookItemId || !detail.detectedShelfLevelId) {
      throw new Error('Thiếu mã bản sách hoặc vị trí phát hiện để cập nhật.')
    }

    const bookItem = await bookItemApi.getBookItemById(detail.bookItemId)
    await bookItemApi.updateBookItem(bookItem.id, {
      bookId: bookItem.bookId,
      barcode: bookItem.barcode,
      expectedShelfLevelId: detail.detectedShelfLevelId,
      currentShelfLevelId: detail.detectedShelfLevelId,
      lastInventoryAtUtc: inventoryUpdatedAtUtc,
      status: 'AVAILABLE',
    })
  }

  async function updateMisplacedBookLocation(detail: InventoryReportDetailItem) {
    if (updatingMisplaced || updatingItemId) {
      throw new Error('Một yêu cầu cập nhật vị trí khác đang được xử lý.')
    }
    if (!inventoryReport) throw new Error('Không tìm thấy báo cáo kiểm kê.')

    setUpdatingItemId(detail.id)
    setUpdateMessage(null)
    try {
      await persistMisplacedBookLocation(detail, inventoryReport.createdAtUtc)
      applyUpdatedMisplacedItems(new Set([detail.id]))
    } finally {
      setUpdatingItemId(null)
    }
  }

  async function updateMisplacedBooks() {
    if (!inventoryReport || misplacedItems.length === 0 || updatingMisplaced || updatingItemId) return

    setUpdatingMisplaced(true)
    setUpdateMessage(null)

    const results = await Promise.allSettled(misplacedItems.map(async (detail) => {
      await persistMisplacedBookLocation(detail, inventoryReport.createdAtUtc)
      return detail.id
    }))

    const updatedDetailIds = new Set(
      results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []),
    )
    const successCount = updatedDetailIds.size
    const failureCount = results.length - successCount

    if (successCount > 0) applyUpdatedMisplacedItems(updatedDetailIds)

    setUpdateMessage({
      text: failureCount === 0
        ? `Đã cập nhật vị trí cho ${successCount} cuốn sách theo kết quả kiểm kê.`
        : `Đã cập nhật ${successCount}/${results.length} cuốn sách; ${failureCount} cuốn chưa cập nhật được.`,
      isError: failureCount > 0,
    })
    setUpdatingMisplaced(false)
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
      : reportApi.getPatrolReport(reportId).then((result) => {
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

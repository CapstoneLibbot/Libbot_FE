import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Eye, FileBarChart, MapPin, RefreshCw, Route, X } from 'lucide-react'
import { formatProjectDateTime } from '@/lib/dateTime'
import {
  inventoryDetailResultStatus,
  reportApi,
  type InventoryReportDetail,
  type InventoryReportDetailItem,
  type InventoryReportListItem,
  type PatrolReportDetail,
  type PatrolReportListItem,
  type ReportPage,
} from '@/lib/reportApi'

type ReportTab = 'patrol' | 'inventory'
const pageSize = 25
const panelClass = 'border border-[#d9dce5] bg-white'
const mutedClass = 'text-xs text-[#687386]'

function ReportsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: ReportTab = searchParams.get('tab') === 'inventory' ? 'inventory' : 'patrol'
  const [page, setPage] = useState(1)
  const [inventoryReports, setInventoryReports] = useState<ReportPage<InventoryReportListItem> | null>(null)
  const [patrolReports, setPatrolReports] = useState<ReportPage<PatrolReportListItem> | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')

    const request = tab === 'inventory'
      ? reportApi.getInventoryReports(page, pageSize).then((result) => {
          if (active) setInventoryReports({
            ...result,
            items: [...result.items].sort((first, second) =>
              (Date.parse(second.createdAtUtc) || 0) - (Date.parse(first.createdAtUtc) || 0)
              || second.reportId.localeCompare(first.reportId),
            ),
          })
        })
      : reportApi.getPatrolReports(page, pageSize).then((result) => {
          if (active) setPatrolReports({
            ...result,
            items: [...result.items].sort((first, second) =>
              (Date.parse(second.createdAtUtc) || 0) - (Date.parse(first.createdAtUtc) || 0)
              || second.reportId.localeCompare(first.reportId),
            ),
          })
        })

    void request
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Không thể tải danh sách báo cáo.')
      })
      .finally(() => { if (active) setLoading(false) })

    return () => { active = false }
  }, [tab, page])

  function changeTab(nextTab: ReportTab) {
    const nextSearchParams = new URLSearchParams(searchParams)
    if (nextTab === 'patrol') nextSearchParams.delete('tab')
    else nextSearchParams.set('tab', nextTab)
    setSearchParams(nextSearchParams, { replace: true })
    setPage(1)
  }

  const list = tab === 'inventory' ? inventoryReports : patrolReports
  const pageCount = Math.max(1, Math.ceil((list?.total ?? 0) / pageSize))

  return (
    <main className="min-h-full bg-[#f9f7fd] p-5 text-[#17181c] sm:p-8">
      <div className="mx-auto max-w-[1280px] space-y-5">
        <header className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
            <FileBarChart className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Báo cáo</h1>
            <p className="mt-0.5 text-sm text-[#596174]">Tra cứu kết quả tuần tra và kiểm kê thư viện</p>
          </div>
        </header>

        <div className={`${panelClass} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
          <div className="inline-flex gap-1 rounded-md bg-[#f2f1f6] p-1" role="tablist" aria-label="Loại báo cáo">
            <button type="button" role="tab" aria-selected={tab === 'patrol'} onClick={() => changeTab('patrol')} className={tabButtonClass(tab === 'patrol')}>
              <Route className="h-4 w-4" /> Báo cáo tuần tra
            </button>
            <button type="button" role="tab" aria-selected={tab === 'inventory'} onClick={() => changeTab('inventory')} className={tabButtonClass(tab === 'inventory')}>
              <ClipboardList className="h-4 w-4" /> Báo cáo kiểm kê
            </button>
          </div>
          <p className={mutedClass}>{list?.total ?? 0} báo cáo</p>
        </div>

        {error && <p role="alert" className="border border-[#efc7c4] bg-[#fff1f0] px-3 py-2 text-sm text-[#a12820]">{error}</p>}

        <section className={`${panelClass} overflow-hidden`}>
          <header className="flex items-center justify-between border-b border-[#e4e6eb] px-4 py-3">
            <h2 className="text-sm font-semibold">{tab === 'inventory' ? 'Danh sách báo cáo kiểm kê' : 'Danh sách báo cáo tuần tra'}</h2>
            {loading && <RefreshCw className="h-4 w-4 animate-spin text-primary" aria-label="Đang tải" />}
          </header>

          {tab === 'inventory'
            ? <InventoryReportList reports={inventoryReports?.items ?? []} onOpen={(id) => navigate(`/reports/inventory/${id}`)} loading={loading} />
            : <PatrolReportList reports={patrolReports?.items ?? []} onOpen={(id) => navigate(`/reports/patrol/${id}`)} loading={loading} />}

          <footer className="flex items-center justify-between border-t border-[#e4e6eb] px-4 py-3">
            <span className={mutedClass}>Trang {page} / {pageCount}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="inline-flex h-8 items-center gap-1 border border-[#d9dce5] px-2.5 text-xs disabled:opacity-40">
                <ChevronLeft className="h-3.5 w-3.5" /> Trước
              </button>
              <button type="button" disabled={page >= pageCount || loading} onClick={() => setPage((value) => value + 1)} className="inline-flex h-8 items-center gap-1 border border-[#d9dce5] px-2.5 text-xs disabled:opacity-40">
                Sau <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </footer>
        </section>

      </div>
    </main>
  )
}

function InventoryReportList({
  reports,
  onOpen,
  loading,
}: {
  reports: InventoryReportListItem[]
  onOpen: (reportId: string) => void
  loading: boolean
}) {
  if (!loading && reports.length === 0) return <EmptyList text="Chưa có báo cáo kiểm kê." />
  return <div className="overflow-x-auto">
    <table className="w-full min-w-[780px] text-left text-sm">
      <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]"><tr>
        <th className="px-4 py-3 font-medium">Nhiệm vụ</th><th className="px-4 py-3 font-medium">Phạm vi</th>
        <th className="px-4 py-3 font-medium">Trạng thái</th><th className="px-4 py-3 font-medium">Ngày tạo</th><th className="px-4 py-3 text-right font-medium">Thao tác</th>
      </tr></thead>
      <tbody className="divide-y divide-[#edf0f4]">
        {reports.map((report) => <tr
          key={report.reportId}
          tabIndex={0}
          onClick={() => onOpen(report.reportId)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onOpen(report.reportId)
            }
          }}
          className="cursor-pointer hover:bg-[#fafafd] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
        >
          <td className="px-4 py-3"><p className="max-w-56 truncate font-medium">{report.jobName || 'Nhiệm vụ kiểm kê'}</p></td>
          <td className="px-4 py-3">{inventoryScopeLabel(report)}</td>
          <td className="px-4 py-3"><InventoryReportStatusBadge status={report.status} /></td>
          <td className="whitespace-nowrap px-4 py-3">{formatProjectDateTime(report.createdAtUtc)}</td>
          <td className="px-4 py-3 text-right"><button type="button" aria-label="Xem chi tiết báo cáo" onClick={(event) => { event.stopPropagation(); onOpen(report.reportId) }} className="inline-flex h-8 w-8 items-center justify-center text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><Eye className="h-4 w-4" /></button></td>
        </tr>)}
      </tbody>
    </table>
  </div>
}

function inventoryScopeLabel(report: InventoryReportListItem) {
  const scopeType = report.scopeType.trim().toUpperCase()
  if (scopeType === 'SHELVES') return `${report.totalShelves} kệ`
  if (scopeType === 'ALL') return 'Toàn bộ kệ'
  return report.scopeType || '—'
}

function InventoryReportStatusBadge({ status }: { status?: number | string }) {
  const normalized = String(status ?? '').toUpperCase()
  const label = normalized === '1' || normalized === 'PROCESS' ? 'Đang xử lý'
    : normalized === '2' || normalized === 'COMPLETE' || normalized === 'COMPLETED' ? 'Hoàn thành'
      : normalized === '3' || normalized === 'FAIL' || normalized === 'FAILED' ? 'Lỗi'
        : normalized === '4' || normalized === 'PARTIALLYCOMPLETED' || normalized === 'PARTIAL' ? 'Hoàn thành một phần'
          : 'Chưa xác định'
  return <StatusBadge status={label} />
}

function PatrolReportStatusBadge({ status }: { status: number | string }) {
  const normalized = String(status).toUpperCase()
  const label = normalized === '1' || normalized === 'PROCESS' ? 'Đang xử lý'
    : normalized === '2' || normalized === 'COMPLETE' || normalized === 'COMPLETED' ? 'Hoàn thành'
      : normalized === '3' || normalized === 'FAIL' || normalized === 'FAILED' ? 'Lỗi'
        : normalized === '4' || normalized === 'PARTIALLYCOMPLETED' || normalized === 'PARTIAL' ? 'Hoàn thành một phần'
          : 'Không xác định được trạng thái nhiệm vụ'
  return <StatusBadge status={label} />
}

function PatrolReportList({
  reports,
  onOpen,
  loading,
}: {
  reports: PatrolReportListItem[]
  onOpen: (reportId: string) => void
  loading: boolean
}) {
  if (!loading && reports.length === 0) return <EmptyList text="Chưa có báo cáo tuần tra." />
  return <div className="overflow-x-auto">
    <table className="w-full min-w-[680px] text-left text-sm">
      <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]"><tr>
        <th className="px-4 py-3 font-medium">Nhiệm vụ</th><th className="px-4 py-3 font-medium">Trạng thái</th><th className="px-4 py-3 font-medium">Ngày tạo</th><th className="px-4 py-3 text-right font-medium">Thao tác</th>
      </tr></thead>
      <tbody className="divide-y divide-[#edf0f4]">
        {reports.map((report) => <tr key={report.reportId} tabIndex={0} onClick={() => onOpen(report.reportId)} onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(report.reportId) }
        }} className="cursor-pointer hover:bg-[#fafafd] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary">
          <td className="px-4 py-3"><p className="max-w-72 truncate font-medium">{report.jobName || 'Nhiệm vụ tuần tra'}</p></td>
          <td className="px-4 py-3"><PatrolReportStatusBadge status={report.status} /></td>
          <td className="whitespace-nowrap px-4 py-3">{formatProjectDateTime(report.createdAtUtc)}</td>
          <td className="px-4 py-3 text-right"><button type="button" aria-label="Xem chi tiết báo cáo" onClick={(event) => { event.stopPropagation(); onOpen(report.reportId) }} className="inline-flex h-8 w-8 items-center justify-center text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><Eye className="h-4 w-4" /></button></td>
        </tr>)}
      </tbody>
    </table>
  </div>
}

export function InventoryReportView({
  report,
  onUpdateMisplacedItem,
  isUpdatingMisplaced,
}: {
  report: InventoryReportDetail
  onUpdateMisplacedItem: (detail: InventoryReportDetailItem) => Promise<void>
  isUpdatingMisplaced: boolean
}) {
  const [selectedShelf, setSelectedShelf] = useState<ShelfReportSummary | null>(null)
  const shelfReports = summarizeInventoryByShelf(report.details)
  return <>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e6eb] px-5 py-4">
      <div><h2 className="text-base font-semibold">Chi tiết báo cáo kiểm kê</h2></div>
      <span className="text-xs text-[#596174]">{formatProjectDateTime(report.createdAtUtc)}</span>
    </header>
    <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
      <Metric label="Số kệ" value={report.totalShelves} />
      <Metric label="Đã quét" value={report.totalBooksScanned} />
      <Metric label="Đúng vị trí" value={report.totalAvailable} tone="green" />
      <Metric label="Sai vị trí" value={report.totalMisplaced} tone="red" />
      <Metric label="Thiếu" value={report.totalMissing} />
    </div>
    <div className="border-t border-[#e4e6eb]">
      <div className="flex items-center justify-between px-5 py-3"><h3 className="text-sm font-semibold">Kết quả theo kệ</h3><span className={mutedClass}>{shelfReports.length} kệ</span></div>
      {shelfReports.length === 0
        ? <p className="px-5 pb-5 text-sm text-[#687386]">Báo cáo này chưa có dữ liệu chi tiết từng kệ.</p>
        : <div className="overflow-x-auto border-t border-[#edf0f4]">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]"><tr><th className="px-5 py-3 font-medium">Kệ</th><th className="px-4 py-3 text-right font-medium">Đã quét</th><th className="px-4 py-3 text-right font-medium">Đúng vị trí</th><th className="px-4 py-3 text-right font-medium">Sai vị trí</th><th className="px-4 py-3 text-right font-medium">Thiếu</th></tr></thead>
            <tbody className="divide-y divide-[#edf0f4]">
              {shelfReports.map((shelf) => <tr key={shelf.key} tabIndex={0} onClick={() => setSelectedShelf(shelf)} onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedShelf(shelf) }
              }} className="cursor-pointer hover:bg-[#fafafd] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary">
                <td className="px-5 py-3 font-medium text-primary">{shelf.label}</td><td className="px-4 py-3 text-right">{shelf.scanned}</td><td className="px-4 py-3 text-right text-emerald-700">{shelf.available}</td><td className="px-4 py-3 text-right text-rose-700">{shelf.misplaced}</td><td className="px-4 py-3 text-right text-amber-800">{shelf.missing}</td>
              </tr>)}
            </tbody>
          </table>
        </div>}
    </div>
    {selectedShelf && (
      <ShelfReportDetailsDialog
        shelf={selectedShelf}
        onClose={() => setSelectedShelf(null)}
        onUpdateMisplacedItem={onUpdateMisplacedItem}
        isUpdatingMisplaced={isUpdatingMisplaced}
      />
    )}
  </>
}

type ShelfReportSummary = {
  key: string
  label: string
  details: InventoryReportDetail['details']
  scanned: number
  available: number
  misplaced: number
  missing: number
}

function summarizeInventoryByShelf(details: InventoryReportDetail['details']): ShelfReportSummary[] {
  const shelves = new Map<string, ShelfReportSummary>()
  details.forEach((detail) => {
    const shelf = detail.expectedShelf || detail.detectedShelf || 'Chưa xác định kệ'
    const summary = shelves.get(shelf) ?? { key: shelf, label: shelf, details: [], scanned: 0, available: 0, misplaced: 0, missing: 0 }
    summary.details.push(detail)
    const result = inventoryDetailResultStatus(detail)
    if (result === 'AVAILABLE' || result === 'VERIFIED') summary.available += 1
    else if (result === 'MISPLACED') summary.misplaced += 1
    else if (result === 'MISSING') summary.missing += 1
    if (result !== 'MISSING' && (Boolean(detail.detectedShelfLevelId) || result === 'AVAILABLE' || result === 'VERIFIED' || result === 'MISPLACED')) summary.scanned += 1
    shelves.set(shelf, summary)
  })
  return [...shelves.values()].sort((first, second) => first.label.localeCompare(second.label, 'vi'))
}

function ShelfReportDetailsDialog({
  shelf,
  onClose,
  onUpdateMisplacedItem,
  isUpdatingMisplaced,
}: {
  shelf: ShelfReportSummary
  onClose: () => void
  onUpdateMisplacedItem: (detail: InventoryReportDetailItem) => Promise<void>
  isUpdatingMisplaced: boolean
}) {
  const [updatingDetailId, setUpdatingDetailId] = useState<string | null>(null)
  const [updatedDetailIds, setUpdatedDetailIds] = useState<Set<string>>(() => new Set())
  const [updateError, setUpdateError] = useState('')

  async function updateItemLocation(detail: InventoryReportDetailItem) {
    setUpdatingDetailId(detail.id)
    setUpdateError('')
    try {
      await onUpdateMisplacedItem(detail)
      setUpdatedDetailIds((current) => new Set(current).add(detail.id))
    } catch (cause) {
      setUpdateError(cause instanceof Error ? cause.message : 'Không thể cập nhật vị trí sách.')
    } finally {
      setUpdatingDetailId(null)
    }
  }

  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={onClose}>
    <section role="dialog" aria-modal="true" aria-labelledby="shelf-report-details-title" onMouseDown={(event) => event.stopPropagation()} className="max-h-[85vh] w-full max-w-5xl overflow-hidden border border-[#d9dce5] bg-white shadow-xl">
      <header className="flex items-start justify-between gap-4 border-b border-[#e4e6eb] px-5 py-4">
        <div><h2 id="shelf-report-details-title" className="text-base font-semibold">Chi tiết kiểm kê {shelf.label}</h2><p className="mt-1 text-xs text-[#687386]">{shelf.details.length} bản ghi</p></div>
        <button type="button" aria-label="Đóng chi tiết kệ" onClick={onClose} className="inline-flex h-8 w-8 items-center justify-center text-[#596174] hover:bg-[#f2f1f6] hover:text-[#17181c]"><X className="h-4 w-4" /></button>
      </header>
      <div className="max-h-[calc(85vh-73px)] overflow-auto">
        {updateError && <p role="alert" className="border-b border-rose-200 bg-rose-50 px-5 py-2 text-sm text-rose-700">{updateError}</p>}
        <table className="w-full min-w-[940px] text-left text-sm">
          <thead className="sticky top-0 bg-[#fafafd] text-xs uppercase text-[#687386]"><tr><th className="px-5 py-3 font-medium">Mã QR</th><th className="px-4 py-3 font-medium">Kết quả</th><th className="px-4 py-3 font-medium">Vị trí dự kiến</th><th className="px-4 py-3 font-medium">Vị trí phát hiện</th><th className="px-4 py-3 font-medium">Thao tác</th></tr></thead>
          <tbody className="divide-y divide-[#edf0f4]">
            {shelf.details.map((detail) => {
              const updated = updatedDetailIds.has(detail.id)
              const resultStatus = updated ? 'AVAILABLE' : inventoryDetailResultStatus(detail) || detail.status
              const canUpdate = !updated
                && inventoryDetailResultStatus(detail) === 'MISPLACED'
                && Boolean(detail.bookItemId)
                && Boolean(detail.detectedShelfLevelId)
              return (
                <tr key={detail.id}>
                  <td className="px-5 py-3 font-mono text-xs">{detail.qrCode || 'Không đọc được QR'}</td>
                  <td className="px-4 py-3"><StatusBadge status={inventoryResultLabel(resultStatus)} /></td>
                  <td className="px-4 py-3">{shelfLabel(updated ? detail.detectedShelf : detail.expectedShelf, updated ? detail.detectedLevelNumber : detail.expectedLevelNumber)}</td>
                  <td className="px-4 py-3">{shelfLabel(detail.detectedShelf, detail.detectedLevelNumber)}</td>
                  <td className="px-4 py-3">
                    {canUpdate ? (
                      <button
                        type="button"
                        disabled={isUpdatingMisplaced || updatingDetailId !== null}
                        onClick={() => void updateItemLocation(detail)}
                        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap bg-primary px-2.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {updatingDetailId === detail.id
                          ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          : <MapPin className="h-3.5 w-3.5" />}
                        {updatingDetailId === detail.id ? 'Đang cập nhật…' : 'Cập nhật vị trí'}
                      </button>
                    ) : updated ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" />Đã cập nhật</span>
                    ) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  </div>
}

function inventoryResultLabel(status: string) {
  const normalized = status.toUpperCase()
  if (normalized === 'AVAILABLE' || normalized === 'VERIFIED' || normalized === 'MISSING') return 'Đúng vị trí'
  if (normalized === 'MISPLACED') return 'Sai vị trí'
  if (normalized === 'FAIL' || normalized === 'FAILED') return 'Lỗi'
  return status
}

export function PatrolReportView({ report }: { report: PatrolReportDetail }) {
  const images = report.data?.images ?? []
  return <>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e6eb] px-5 py-4">
      <div><h2 className="text-base font-semibold">Chi tiết báo cáo tuần tra</h2></div>
      <div className="flex items-center gap-3"><PatrolReportStatusBadge status={report.status} /><span className="text-xs text-[#596174]">{formatProjectDateTime(report.createdAtUtc)}</span></div>
    </header>
    <div className="grid gap-3 p-4">
      <Metric label="Ảnh đã chụp" value={images.length} />
    </div>
    <div className="border-t border-[#e4e6eb] px-5 py-4">
      <h3 className="mb-3 text-sm font-semibold">Ảnh tuần tra</h3>
      {images.length === 0
        ? <p className="text-sm text-[#687386]">Báo cáo này chưa có ảnh được lưu.</p>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((image, index) => <PatrolReportImage key={image.evidence_id || index} jobId={report.jobId} image={image} />)}
        </div>}
    </div>
  </>
}

function PatrolReportImage({ jobId, image }: { jobId: string; image: NonNullable<NonNullable<PatrolReportDetail['data']>['images']>[number] }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    setImageUrl(null)
    setError(false)
    if (!image.evidence_id) {
      setError(true)
      return
    }
    let active = true
    void reportApi.getPatrolImageUrl(jobId, image.evidence_id)
      .then((result) => { if (active) setImageUrl(result.downloadUrl) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [jobId, image.evidence_id])

  return <figure className="overflow-hidden border border-[#e4e6eb] bg-[#fcfcfd]">
    {imageUrl && !error
      ? <a href={imageUrl} target="_blank" rel="noreferrer"><img src={imageUrl} alt={image.endpoint_name ? `Ảnh tại ${image.endpoint_name}` : 'Ảnh bằng chứng tuần tra'} className="h-48 w-full object-cover" onError={() => setError(true)} /></a>
      : <div className="flex h-48 items-center justify-center px-4 text-center text-sm text-[#687386]">{error ? 'Không tải được ảnh.' : 'Đang tải ảnh...'}</div>}
    <figcaption className="px-3 py-2 text-xs text-[#596174]">
      <p>{image.endpoint_name || image.category || 'Ảnh tuần tra'}</p>
      {image.observed_at && <p className="mt-1">{formatProjectDateTime(image.observed_at)}</p>}
    </figcaption>
  </figure>
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: 'green' | 'red' }) {
  const valueColor = tone === 'green' ? 'text-emerald-700' : tone === 'red' ? 'text-rose-700' : 'text-[#17181c]'
  return <div className="border border-[#e4e6eb] bg-[#fcfcfd] px-4 py-3"><p className="text-xs text-[#687386]">{label}</p><p className={`mt-1 text-xl font-semibold ${valueColor}`}>{value}</p></div>
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase()
  const className = normalized === 'COMPLETE' || normalized === 'COMPLETED' || normalized === 'AVAILABLE' || normalized === 'VERIFIED' || normalized === 'ĐÚNG VỊ TRÍ' || normalized === 'HOÀN THÀNH'
    ? 'bg-emerald-50 text-emerald-700'
    : normalized === 'PARTIAL' || normalized === 'MISSING' || normalized === 'UNKNOWN' || normalized === 'ĐANG XỬ LÝ' || normalized === 'HOÀN THÀNH MỘT PHẦN'
      ? 'bg-amber-50 text-amber-800'
      : normalized === 'MISPLACED' || normalized === 'FAIL' || normalized === 'FAILED' || normalized === 'AMBIGUOUS' || normalized === 'SAI VỊ TRÍ' || normalized === 'LỖI'
        ? 'bg-rose-50 text-rose-700'
        : 'bg-slate-100 text-slate-700'
  return <span className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold ${className}`}>
    {normalized === 'MISPLACED' || normalized === 'FAIL' || normalized === 'FAILED' || normalized === 'SAI VỊ TRÍ' || normalized === 'LỖI' ? <AlertTriangle className="h-3 w-3" /> : null}{status}
  </span>
}

function EmptyList({ text }: { text: string }) {
  return <div className="px-5 py-10 text-center text-sm text-[#687386]">{text}</div>
}

function shelfLabel(shelf: string | null, level: number | null) {
  if (!shelf && level == null) return '—'
  return `${shelf ?? 'Kệ'}${level == null ? '' : ` · tầng ${level}`}`
}

function tabButtonClass(active: boolean) {
  return active
    ? 'inline-flex h-9 items-center gap-2 rounded bg-white px-3 text-sm font-semibold text-primary shadow-sm'
    : 'inline-flex h-9 items-center gap-2 rounded px-3 text-sm font-medium text-[#596174] hover:text-[#17181c]'
}

export default ReportsPage

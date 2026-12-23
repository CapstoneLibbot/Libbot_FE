import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, MapPin, RefreshCw, X } from 'lucide-react'
import { formatProjectDateTime } from '@/lib/dateTime'
import { inventoryDetailResultStatus, reportApi, type InventoryReportDetail, type InventoryReportDetailItem, type PatrolReportDetail } from '@/lib/reportApi'
const mutedClass = 'text-xs text-[#687386]'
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
        shelf={shelfReports.find((s) => s.key === selectedShelf.key) ?? selectedShelf}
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
          <thead className="sticky top-0 bg-[#fafafd] text-xs uppercase text-[#687386]"><tr><th className="px-5 py-3 font-medium">Mã QR</th><th className="px-4 py-3 font-medium">Kết quả</th><th className="px-4 py-3 font-medium">Nghiêng</th><th className="px-4 py-3 font-medium">Vị trí dự kiến</th><th className="px-4 py-3 font-medium">Vị trí phát hiện</th><th className="px-4 py-3 font-medium">Duyệt</th><th className="px-4 py-3 font-medium">Thao tác</th></tr></thead>
          <tbody className="divide-y divide-[#edf0f4]">
            {shelf.details.map((detail) => {
              const updated = updatedDetailIds.has(detail.id) || (detail.reviewStatus ?? '').toUpperCase() === 'APPROVED'
              const rejected = (detail.reviewStatus ?? '').toUpperCase() === 'REJECTED'
              const resultStatus = updated ? (inventoryDetailResultStatus(detail) === 'MISPLACED' ? 'AVAILABLE' : inventoryDetailResultStatus(detail) || detail.status) : inventoryDetailResultStatus(detail) || detail.status
              const canApprove = !updated && !rejected
                && (detail.reviewStatus ? detail.reviewStatus.toUpperCase() === 'PENDING_REVIEW' : inventoryDetailResultStatus(detail) === 'MISPLACED')
                && Boolean(detail.bookItemId)
              return (
                <tr key={detail.id}>
                  <td className="px-5 py-3 font-mono text-xs">{detail.qrCode || 'Không đọc được QR'}</td>
                  <td className="px-4 py-3"><StatusBadge status={inventoryResultLabel(resultStatus)} /></td>
                  <td className="px-4 py-3 text-xs">{detail.isTilted ? <span className="font-medium text-amber-700">Nghiêng</span> : '—'}</td>
                  <td className="px-4 py-3">{shelfLabel(updated && detail.detectedShelf ? detail.detectedShelf : detail.expectedShelf, updated && detail.detectedLevelNumber ? detail.detectedLevelNumber : detail.expectedLevelNumber)}</td>
                  <td className="px-4 py-3">{shelfLabel(detail.detectedShelf, detail.detectedLevelNumber)}</td>
                  <td className="px-4 py-3 text-xs">
                    {updated ? <span className="font-medium text-emerald-700">Đã duyệt</span> : rejected ? <span className="font-medium text-rose-700">Từ chối</span> : <span className="text-amber-700">Chờ duyệt</span>}
                  </td>
                  <td className="px-4 py-3">
                    {canApprove ? (
                      <button
                        type="button"
                        disabled={isUpdatingMisplaced || updatingDetailId !== null}
                        onClick={() => void updateItemLocation(detail)}
                        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap bg-primary px-2.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {updatingDetailId === detail.id
                          ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          : <MapPin className="h-3.5 w-3.5" />}
                        {updatingDetailId === detail.id ? 'Đang duyệt…' : 'Duyệt cập nhật'}
                      </button>
                    ) : updated ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" />Đã duyệt</span>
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
  if (normalized === 'AVAILABLE' || normalized === 'VERIFIED') return 'Đúng vị trí'
  if (normalized === 'MISSING') return 'Thiếu'
  if (normalized === 'MISPLACED') return 'Sai vị trí'
  if (normalized === 'FAIL' || normalized === 'FAILED') return 'Lỗi'
  return status
}

export function PatrolReportView({ report }: { report: PatrolReportDetail }) {
  const items = report.items ?? []
  const legacyImages = report.data?.images ?? []
  const totalEndpoints = report.totalEndpoints ?? items.length
  const capturedCount = report.capturedCount ?? (items.length > 0 ? items.filter((i) => i.status === 'CAPTURED').length : legacyImages.length)
  const failedCount = report.failedCount ?? items.filter((i) => i.status === 'FAILED').length

  return <>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e6eb] px-5 py-4">
      <div>
        <h2 className="text-base font-semibold">Chi tiết báo cáo tuần tra{report.jobName ? ` — ${report.jobName}` : ''}</h2>
        {(report.mapName || report.robotName) && (
          <p className="mt-0.5 text-xs text-[#687386]">
            {report.mapName ? `Bản đồ: ${report.mapName}` : ''}
            {report.mapName && report.robotName ? ' • ' : ''}
            {report.robotName ? `Robot: ${report.robotName}` : ''}
          </p>
        )}
      </div>
      <div className="flex items-center gap-3"><StatusBadge status={String(report.status)} /><span className="text-xs text-[#596174]">{formatProjectDateTime(report.createdAtUtc)}</span></div>
    </header>
    <div className="grid gap-3 p-4 sm:grid-cols-3">
      <Metric label="Tổng điểm tuần tra" value={totalEndpoints} />
      <Metric label="Đã chụp thành công" value={capturedCount} tone="green" />
      <Metric label="Điểm lỗi" value={failedCount} tone={failedCount > 0 ? 'red' : undefined} />
    </div>
    <div className="border-t border-[#e4e6eb] px-5 py-4">
      <h3 className="mb-3 text-sm font-semibold">Chi tiết từng điểm tuần tra (Cloudflare R2)</h3>
      {items.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <figure key={item.id} className="overflow-hidden border border-[#e4e6eb] bg-[#fcfcfd]">
              {item.imageUrl ? (
                <a href={item.imageUrl} target="_blank" rel="noreferrer">
                  <img
                    src={item.imageUrl}
                    alt={item.endpointName ? `Điểm #${item.sequence}: ${item.endpointName}` : `Điểm #${item.sequence}`}
                    className="h-48 w-full object-cover"
                  />
                </a>
              ) : (
                <div className="flex h-48 items-center justify-center px-4 text-center text-sm text-[#687386]">
                  {item.status === 'FAILED' ? (item.failureReason || 'Chụp ảnh thất bại.') : 'Chưa có ảnh.'}
                </div>
              )}
              <figcaption className="space-y-1 px-3 py-2 text-xs text-[#596174]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#17181c]">#{item.sequence} {item.endpointName || 'Điểm tuần tra'}</span>
                  <StatusBadge status={item.status} />
                </div>
                {item.capturedAtUtc && <p>{formatProjectDateTime(item.capturedAtUtc)}</p>}
                {item.failureReason && <p className="text-rose-700">{item.failureReason}</p>}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : legacyImages.length === 0 ? (
        <p className="text-sm text-[#687386]">Báo cáo này chưa có ảnh được lưu.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {legacyImages.map((image, index) => <PatrolReportImage key={image.evidence_id || index} jobId={report.jobId} image={image} />)}
        </div>
      )}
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

function shelfLabel(shelf: string | null, level: number | null) {
  if (!shelf && level == null) return '—'
  return `${shelf ?? 'Kệ'}${level == null ? '' : ` · tầng ${level}`}`
}

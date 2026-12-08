import { useEffect, useState } from 'react'
import { AlertTriangle, Boxes, CheckCircle2, FileBarChart, RefreshCw, XCircle } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { inventoryApi } from '@/lib/inventoryApi'
import { apiGet } from '@/lib/jobApi'
import type { InventoryReportResult, InventoryRuntime } from '@/lib/inventoryApi'
import { formatProjectDateTime } from '@/lib/dateTime'

const inputClassName = 'h-10 w-full border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none placeholder:text-[#89909d] focus:border-primary'
const selectClassName = `${inputClassName} appearance-none`
const jobPattern = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'

function InventoryResultsPage() {
  const [searchParams] = useSearchParams()
  const [jobId, setJobId] = useState('')
  const [runtimeId, setRuntimeId] = useState<InventoryRuntime>('real')
  const [scopeType, setScopeType] = useState<'SHELF' | 'AREA'>('SHELF')
  const [reportType, setReportType] = useState<'INVENTORY' | 'MISPLACED_BOOK_DETECTION'>('INVENTORY')
  const [report, setReport] = useState<InventoryReportResult | null>(null)
  const [reportJobId, setReportJobId] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [reviewing, setReviewing] = useState<'accept' | 'reject' | null>(null)
  const [reviewMessage, setReviewMessage] = useState('')

  useEffect(() => {
    const requestedJobId = searchParams.get('jobId')
    if (!requestedJobId) return
    const requestedRuntime = searchParams.get('runtimeId') === 'sim' ? 'sim' : 'real'
    setJobId(requestedJobId)
    setRuntimeId(requestedRuntime)
    setError('')
    void inventoryApi.getReport(requestedJobId, requestedRuntime)
      .then((result) => { setReport(result); setReportJobId(requestedJobId) })
      .catch((requestError) => setError(requestError instanceof Error ? requestError.message : 'Không thể tải báo cáo kiểm kê này.'))
  }, [searchParams])

  const visualCheckStatus = report?.visualCheckStatus ?? report?.details?.visual_check_status
  const leaningBookCount = report?.totalLeaningBookDetections
    ?? report?.details?.leaning_book_observations?.length
    ?? 0
  const missingQrCount = report?.details?.missing_qr_count
    ?? report?.details?.missing_qr_books?.length
    ?? 0
  const reviewStatus = report?.details?.review_status ?? 'PENDING_REVIEW'

  async function handleReview(accept: boolean) {
    if (!reportJobId || reviewing) return
    setReviewing(accept ? 'accept' : 'reject')
    setError('')
    setReviewMessage('')
    try {
      const res = accept
        ? await inventoryApi.acceptReport(reportJobId)
        : await inventoryApi.rejectReport(reportJobId)
      const refreshed = await inventoryApi.getReport(reportJobId, runtimeId)
      setReport(refreshed)
      setReviewMessage(
        accept
          ? `Đã duyệt báo cáo và cập nhật ${res.appliedUpdates} bản ghi sách vào kho.`
          : 'Đã từ chối báo cáo; dữ liệu kho giữ nguyên.',
      )
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Không thể xử lý duyệt báo cáo.')
    } finally {
      setReviewing(null)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setReport(null)
    try {
      const result = await inventoryApi.generateReport({
        jobId: jobId.trim(),
        runtimeId,
        scopeType,
        reportType,
      })
      setReport(result)
      setReportJobId(jobId.trim())
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Không thể tạo báo cáo.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 text-[#17181c] sm:p-8">
      <div className="mx-auto max-w-[1180px] space-y-5">
        <header className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><FileBarChart className="h-5 w-5" /></div>
          <div><h1 className="text-2xl font-bold">Kết quả kiểm kê</h1><p className="mt-0.5 text-sm text-[#596174]">Xem mã QR và tình trạng sách nghiêng/đổ theo từng kệ</p></div>
        </header>

        <form onSubmit={(event) => void handleSubmit(event)} className="max-w-3xl space-y-5 border border-[#d9dce5] bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e6eb] pb-4"><h2 className="text-base font-semibold">Tạo báo cáo</h2><div className="inline-flex border border-[#d7d9e2] bg-[#f5f4f8] p-1" role="group" aria-label="Môi trường chạy">{(['real', 'sim'] as const).map((runtime) => <button key={runtime} type="button" aria-pressed={runtimeId === runtime} onClick={() => setRuntimeId(runtime)} className={runtimeId === runtime ? 'h-8 min-w-20 bg-white px-3 text-xs font-semibold text-primary shadow-sm' : 'h-8 min-w-20 px-3 text-xs font-medium text-[#596174] hover:text-[#17181c]'}>{runtime.toUpperCase()}</button>)}</div></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5 text-sm font-medium sm:col-span-2">Mã nhiệm vụ <span className="text-[#b42318]">*</span><input required pattern={jobPattern} title="Nhập mã nhiệm vụ GUID hợp lệ" value={jobId} onChange={(event) => setJobId(event.target.value)} placeholder="00000000-0000-0000-0000-000000000000" className={inputClassName} /></label>
            <label className="block space-y-1.5 text-sm font-medium">Phạm vi<select value={scopeType} onChange={(event) => setScopeType(event.target.value as 'SHELF' | 'AREA')} className={selectClassName}><option value="SHELF">Kệ</option><option value="AREA">Khu vực</option></select></label>
            <label className="block space-y-1.5 text-sm font-medium">Loại báo cáo<select value={reportType} onChange={(event) => setReportType(event.target.value as 'INVENTORY' | 'MISPLACED_BOOK_DETECTION')} className={selectClassName}><option value="INVENTORY">Kiểm kê</option><option value="MISPLACED_BOOK_DETECTION">Phát hiện sách sai vị trí</option></select></label>
          </div>
          {error && <p role="alert" className="border border-[#efc7c4] bg-[#fff1f0] px-3 py-2 text-sm text-[#a12820]">{error}</p>}
          <div className="flex justify-end border-t border-[#e4e6eb] pt-4"><button type="submit" disabled={submitting} className="inline-flex h-10 items-center gap-2 bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60">{submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileBarChart className="h-4 w-4" />}{submitting ? 'Đang tạo…' : 'Tạo báo cáo'}</button></div>
        </form>

        {report && <section aria-live="polite" className="space-y-4">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Tóm tắt báo cáo</h2>
              <p className="mt-1 font-mono text-xs text-[#687386]">Mã báo cáo: {report.reportId}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2.5 py-1 text-xs font-semibold ${
                reviewStatus === 'ACCEPTED'
                  ? 'bg-[#dcfce7] text-[#15803d]'
                  : reviewStatus === 'REJECTED'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-800'
              }`}>
                {reviewStatus === 'ACCEPTED'
                  ? 'Đã duyệt & Cập nhật kho'
                  : reviewStatus === 'REJECTED'
                    ? 'Đã từ chối'
                    : 'Chờ Admin duyệt'}
              </span>
              <span className="border border-[#d9dce5] bg-white px-2.5 py-1 text-xs font-semibold text-[#414856]">{report.reportType} / {report.runtimeId.toUpperCase()}</span>
            </div>
          </header>

          {reviewMessage && <p className="border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-2 text-sm text-[#15803d]">{reviewMessage}</p>}

          {reviewStatus === 'PENDING_REVIEW' && runtimeId === 'real' && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-200 bg-amber-50/70 px-4 py-3">
              <p className="text-xs text-amber-900">
                Báo cáo đang ở trạng thái <strong>Chờ duyệt</strong>. Dữ liệu kho chưa thay đổi cho đến khi Admin xác nhận.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={reviewing !== null}
                  onClick={() => void handleReview(false)}
                  className="inline-flex h-9 items-center gap-1.5 border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  {reviewing === 'reject' ? 'Đang từ chối...' : 'Từ chối'}
                </button>
                <button
                  type="button"
                  disabled={reviewing !== null}
                  onClick={() => void handleReview(true)}
                  className="inline-flex h-9 items-center gap-1.5 bg-[#15803d] px-4 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {reviewing === 'accept' ? 'Đang cập nhật...' : 'Duyệt & Cập nhật kho (Accept)'}
                </button>
              </div>
            </div>
          )}
          {runtimeId === 'sim' && <p className="border border-[#ecd9a8] bg-[#fff8e8] px-3 py-2 text-sm text-[#765600]">Báo cáo mô phỏng chỉ có hiệu lực tạm thời và không được lưu vào cơ sở dữ liệu.</p>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="border border-[#d9dce5] bg-white px-4 py-4"><p className="text-xs font-medium uppercase text-[#687386]">Số kệ</p><p className="mt-2 text-2xl font-semibold">{report.totalShelves ?? '—'}</p></div>
            <div className="border border-[#d9dce5] bg-white px-4 py-4"><p className="text-xs font-medium uppercase text-[#687386]">Mã QR đã quét</p><p className="mt-2 text-2xl font-semibold">{report.totalBooksScanned}</p></div>
            <div className="border border-[#d9dce5] bg-white px-4 py-4"><p className="text-xs font-medium uppercase text-[#687386]">Đúng vị trí</p><p className="mt-2 text-2xl font-semibold text-[#237a45]">{report.totalAvailable ?? '—'}</p></div>
            <div className="border border-[#e7cfcc] bg-white px-4 py-4"><p className="flex items-center gap-2 text-xs font-medium uppercase text-[#8d4a46]"><AlertTriangle className="h-4 w-4" /> Sai vị trí</p><p className="mt-2 text-2xl font-semibold text-[#a12820]">{report.totalMisplaced}</p></div>
            <div className="border border-[#d9dce5] bg-white px-4 py-4"><p className="flex items-center gap-2 text-xs font-medium uppercase text-[#687386]"><Boxes className="h-4 w-4" /> Thiếu</p><p className="mt-2 text-2xl font-semibold">{report.totalMissing}</p></div>
            <div className="border border-[#d9dce5] bg-white px-4 py-4"><p className="text-xs font-medium uppercase text-[#687386]">QR chưa xác định</p><p className="mt-2 text-2xl font-semibold">{report.totalUnknown ?? report.details?.unknown_qr_codes?.length ?? '—'}</p></div>
            <div className="border border-[#d9dce5] bg-white px-4 py-4"><p className="text-xs font-medium uppercase text-[#687386]">QR trùng lặp</p><p className="mt-2 text-2xl font-semibold">{report.details?.ambiguous_qr_codes?.length ?? 0}</p></div>
            <div className="border border-[#f5d0fe] bg-white px-4 py-4"><p className="text-xs font-medium uppercase text-[#86198f]">Sách thiếu QR</p><p className="mt-2 text-2xl font-semibold text-[#a21caf]">{missingQrCount}</p></div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#d9dce5] bg-white px-4 py-4">
            <div>
              <p className="text-xs font-medium uppercase text-[#687386]">Kiểm tra sách nghiêng/đổ</p>
              <p className="mt-1 text-sm font-semibold">{visualCheckStatusLabel(visualCheckStatus)}</p>
            </div>
            <p className="text-sm text-[#596174]">Phát hiện: <span className="font-semibold text-[#17181c]">{leaningBookCount}</span></p>
          </div>
          {report.details?.shelves && <div className="space-y-3">
            <h3 className="text-sm font-semibold">Lượt quét theo kệ và tầng</h3>
            {report.details.shelves.map((shelf) => {
              const shelfStatus = shelf.visual_check_status ?? visualCheckStatus
              const observations = report.details?.leaning_book_observations?.filter((item) => item.shelf_id === shelf.shelf_id) ?? []
              return <article key={shelf.shelf_id} className="border border-[#d9dce5] bg-white">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e6eb] px-4 py-3">
                  <h4 className="text-sm font-semibold">{shelf.shelf_code}</h4>
                  <span className="text-xs text-[#596174]">{visualCheckStatusLabel(shelfStatus)} · {shelf.leaning_book_count ?? observations.length} phát hiện</span>
                </header>
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                  {shelf.levels.map((level) => <div key={level.shelf_level_id} className="border border-[#e4e6eb] bg-[#fbfbfc] p-3">
                    <p className="text-xs font-semibold uppercase text-[#687386]">Tầng {level.level_number}</p>
                    <p className="mt-2 break-all font-mono text-xs">{level.scanned_qr_codes.length ? level.scanned_qr_codes.join(', ') : 'Chưa phát hiện mã QR nào'}</p>
                  </div>)}
                </div>
                <div className="border-t border-[#e4e6eb] px-4 py-3">
                  <h5 className="text-xs font-semibold uppercase text-[#687386]">Phát hiện sách nghiêng/đổ</h5>
                  {observations.length > 0 ? <ul className="mt-2 space-y-1.5 text-xs text-[#596174]">
                    {observations.map((item) => <li key={item.observation_id}>
                      Góc {item.tilt_degrees.toFixed(1)}° · độ tin cậy {(item.confidence * 100).toFixed(0)}% · {formatProjectDateTime(item.observed_at_utc)}
                      <InventoryEvidenceImage jobId={reportJobId} observationId={item.observation_id} />
                    </li>)}
                  </ul> : <p className="mt-2 text-xs text-[#687386]">{emptyVisualCheckMessage(shelfStatus)}</p>}
                </div>
              </article>
            })}
          </div>}
          {((report.details?.misplaced_qr_codes?.length ?? 0) > 0 || (report.details?.missing_qr_codes?.length ?? 0) > 0 || (report.details?.unknown_qr_codes?.length ?? 0) > 0 || (report.details?.ambiguous_qr_codes?.length ?? 0) > 0) && <div className="grid gap-3 md:grid-cols-4">
            {report.details?.misplaced_qr_codes?.length ? <IssueList title="Mã QR sai vị trí" values={report.details.misplaced_qr_codes} /> : null}
            {report.details?.missing_qr_codes?.length ? <IssueList title="Sách không tìm thấy" values={report.details.missing_qr_codes} /> : null}
            {report.details?.unknown_qr_codes?.length ? <IssueList title="Mã QR chưa xác định" values={report.details.unknown_qr_codes} /> : null}
            {report.details?.ambiguous_qr_codes?.length ? <IssueList title="Mã QR trùng lặp" values={report.details.ambiguous_qr_codes} /> : null}
          </div>}
        </section>}
      </div>
    </div>
  )
}

function InventoryEvidenceImage({ jobId, observationId }: { jobId: string; observationId: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  async function loadImage() {
    setLoading(true)
    setError(false)
    try {
      const result = await apiGet<{ downloadUrl?: string; imageBase64?: string }>(
        `/api/workflow-data/inventory/evidence/${encodeURIComponent(observationId)}/download-url?jobId=${encodeURIComponent(jobId)}`,
      )
      const nextUrl = result.downloadUrl ?? (result.imageBase64 ? `data:image/jpeg;base64,${result.imageBase64}` : null)
      if (!nextUrl) throw new Error('Image unavailable')
      setUrl(nextUrl)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }
  return <div className="mt-1">
    {url ? <img src={url} alt="Ảnh sách nghiêng" className="max-h-48 max-w-full object-contain" /> :
      <button type="button" onClick={() => void loadImage()} disabled={loading || !jobId} className="text-primary underline">
        {loading ? 'Đang tải ảnh…' : 'Xem ảnh'}
      </button>}
    {error && <span className="ml-2 text-rose-700">Không tải được ảnh.</span>}
  </div>
}

function visualCheckStatusLabel(status: string | undefined) {
  switch (status) {
    case 'COMPLETED': return 'Đã kiểm tra'
    case 'PARTIAL': return 'Kiểm tra một phần'
    case 'UNAVAILABLE': return 'Không kiểm tra được'
    case 'NOT_RUN': return 'Chưa chạy trong mô phỏng'
    default: return 'Chưa có dữ liệu kiểm tra'
  }
}

function emptyVisualCheckMessage(status: string | undefined) {
  switch (status) {
    case 'COMPLETED': return 'Không phát hiện sách nghiêng/đổ ở kệ này.'
    case 'PARTIAL': return 'Lượt kiểm tra chưa hoàn tất; không có phát hiện nào được lưu.'
    case 'UNAVAILABLE': return 'Camera hoặc detector không sẵn sàng trong lượt quét này.'
    case 'NOT_RUN': return 'Chế độ mô phỏng không chạy detector hình ảnh.'
    default: return 'Chưa có dữ liệu kiểm tra hình ảnh cho kệ này.'
  }
}

function IssueList({ title, values }: { title: string; values: string[] }) {
  return <section className="border border-[#d9dce5] bg-white p-4">
    <h3 className="text-sm font-semibold">{title}</h3>
    <ul className="mt-2 space-y-1 font-mono text-xs text-[#596174]">{values.map((value) => <li key={value} className="break-all">{value}</li>)}</ul>
  </section>
}

export default InventoryResultsPage

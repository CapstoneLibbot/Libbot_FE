import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Camera, CheckCircle2, RefreshCw, ScanSearch, ShieldAlert } from 'lucide-react'
import {
  getRobotRuntimes,
  inspectRobotShelf,
  type ShelfInspectionResult,
} from '@/features/maps/api/runtimeApi'
import RealtimeCamera from '@/features/maps/components/RealtimeCamera'
import type { RobotRuntime } from '@/features/maps/types/runtime'

function ShelfCameraTest() {
  const [runtime, setRuntime] = useState<RobotRuntime | null>(null)
  const [loadingRuntime, setLoadingRuntime] = useState(true)
  const [inspecting, setInspecting] = useState(false)
  const [autoMode, setAutoMode] = useState(false)
  const [result, setResult] = useState<ShelfInspectionResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadRuntime = useCallback(async () => {
    setLoadingRuntime(true)
    try {
      const list = await getRobotRuntimes()
      const real = list.find((r) => r.id.toLowerCase() === 'real') ?? list[0] ?? null
      setRuntime(real)
    } catch {
      setRuntime(null)
    } finally {
      setLoadingRuntime(false)
    }
  }, [])

  useEffect(() => {
    void loadRuntime()
  }, [loadRuntime])

  const runInspect = useCallback(async () => {
    if (inspecting) return
    setInspecting(true)
    setError(null)
    try {
      const data = await inspectRobotShelf('real', true)
      if (data.status !== 'ok') {
        setError(data.message ?? 'Không thể phân tích khung hình từ camera robot.')
      } else {
        setResult(data)
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as { message?: string })?.message ||
        'Lỗi kết nối tới Robot khi phân tích kệ.'
      setError(msg)
      setAutoMode(false)
    } finally {
      setInspecting(false)
    }
  }, [inspecting])

  useEffect(() => {
    if (!autoMode) return
    const timer = window.setInterval(() => {
      void runInspect()
    }, 2500)
    return () => window.clearInterval(timer)
  }, [autoMode, runInspect])

  const connected = Boolean(runtime?.connected && !runtime?.stale)
  const books = result?.books ?? []
  const summary = result?.summary

  return (
    <div className="min-h-full bg-[#f4f5f8] p-5 md:p-6">
      <div className="mx-auto max-w-[1440px] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#17181c]">Test Camera Nhận Diện Kệ Sách</h1>
            <p className="text-xs text-[#64748b]">
              Đưa camera Robot ra trước kệ và bấm Phân tích để kiểm tra nhận diện Tầng 1/2, Sách, Độ nghiêng và QR (không cần token riêng).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadRuntime()}
              disabled={loadingRuntime}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-3 text-xs font-semibold text-[#334155] hover:bg-[#f8fafc]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRuntime ? 'animate-spin' : ''}`} />
              Làm mới trạng thái
            </button>

            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-[#d7d9e2] bg-white px-3 text-xs font-semibold text-[#334155]">
              <input
                type="checkbox"
                checked={autoMode}
                onChange={(e) => setAutoMode(e.target.checked)}
                disabled={!connected}
                className="accent-primary"
              />
              Tự động quét mỗi 2.5s
            </label>

            <button
              type="button"
              disabled={!connected || inspecting}
              onClick={() => void runInspect()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ScanSearch className="h-4 w-4" />
              {inspecting ? 'Đang phân tích...' : 'Chụp & Phân tích Kệ'}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Live Camera Stream */}
          <div className="rounded-lg border border-[#d9dce5] bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#596174]">
                <Camera className="h-4 w-4 text-primary" />
                Video Trực Tiếp (Để căn góc kệ)
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  connected ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#f1f5f9] text-[#64748b]'
                }`}
              >
                {connected ? 'Robot Online' : 'Robot Offline'}
              </span>
            </div>

            <RealtimeCamera
              runtimeId="real"
              connected={connected}
              mappingActive={false}
              scanActive={inspecting || autoMode}
              title="Camera Robot Thật"
              activityLabel={inspecting ? 'Đang phân tích kệ & đọc QR...' : 'Đang phát video trực tiếp'}
            />
          </div>

          {/* Annotated Result Image */}
          <div className="rounded-lg border border-[#d9dce5] bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#596174]">
                <ScanSearch className="h-4 w-4 text-primary" />
                Ảnh Kết Quả Nhận Diện
              </span>
              {result?.tiers && (
                <span className="font-mono text-[11px] text-[#64748b]">
                  Divider y={result.tiers.divider_y} ({result.tiers.divider_source})
                </span>
              )}
            </div>

            {result?.image_base64 ? (
              <div className="overflow-hidden rounded-md border border-[#e2e8f0] bg-[#0f172a]">
                <img
                  src={`data:image/jpeg;base64,${result.image_base64}`}
                  alt="Kết quả phân tích kệ sách"
                  className="h-auto w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex min-h-[300px] items-center justify-center rounded-md border border-dashed border-[#cbd5e1] bg-[#f8fafc] p-6 text-center text-sm text-[#64748b]">
                Bấm nút <strong>Chụp &amp; Phân tích Kệ</strong> ở góc trên để xem khung sách, đường chia tầng 1/2, góc nghiêng và mã QR.
              </div>
            )}
          </div>
        </div>

        {/* Summary & Book Table */}
        {summary && (
          <div className="space-y-4 rounded-lg border border-[#d9dce5] bg-white p-5 shadow-xs">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3">
                <p className="text-[11px] text-[#64748b]">Tổng số sách</p>
                <p className="mt-0.5 text-xl font-bold text-[#17181c]">{summary.total_books}</p>
              </div>
              <div className="rounded-md border border-[#bbf7d0] bg-[#f0fdf4] p-3">
                <p className="text-[11px] text-[#15803d]">Đọc được QR</p>
                <p className="mt-0.5 text-xl font-bold text-[#15803d]">{summary.ok_count}</p>
              </div>
              <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] p-3">
                <p className="text-[11px] text-[#b91c1c]">Thiếu / Chưa đọc QR</p>
                <p className="mt-0.5 text-xl font-bold text-[#b91c1c]">{summary.missing_qr_count}</p>
              </div>
              <div className="rounded-md border border-[#fde68a] bg-[#fffbeb] p-3">
                <p className="text-[11px] text-[#b45309]">Sách bị nghiêng</p>
                <p className="mt-0.5 text-xl font-bold text-[#b45309]">{summary.tilted_count}</p>
              </div>
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3">
                <p className="text-[11px] text-[#64748b]">Tầng 2 (Trên)</p>
                <p className="mt-0.5 text-xl font-bold text-[#17181c]">{summary.tier_2_count}</p>
              </div>
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-3">
                <p className="text-[11px] text-[#64748b]">Tầng 1 (Dưới)</p>
                <p className="mt-0.5 text-xl font-bold text-[#17181c]">{summary.tier_1_count}</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-md border border-[#e2e8f0]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8fafc] text-[11px] font-bold uppercase text-[#596174]">
                  <tr>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">Tầng</th>
                    <th className="px-3 py-2.5">Mã QR</th>
                    <th className="px-3 py-2.5">Trạng thái QR</th>
                    <th className="px-3 py-2.5">Độ nghiêng</th>
                    <th className="px-3 py-2.5">Tọa độ khung (px)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e8f0] bg-white">
                  {books.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-[#64748b]">
                        Không phát hiện cuốn sách nào trong khung hình.
                      </td>
                    </tr>
                  ) : (
                    books.map((book) => (
                      <tr key={`${book.book_index}-${book.level_number}`}>
                        <td className="px-3 py-2 font-semibold text-[#17181c]">{book.book_index}</td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-[#f1f5f9] px-2 py-0.5 font-semibold text-[#334155]">
                            Tầng {book.level_number}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono font-medium text-[#17181c]">
                          {book.qr_code ?? '—'}
                        </td>
                        <td className="px-3 py-2">
                          {book.status === 'MISSING_QR' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">
                              <AlertTriangle className="h-3 w-3" />
                              Thiếu / Không đọc được QR
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Đã đọc QR
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {book.is_tilted ? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                              Nghiêng ({book.tilt_angle_deg}°)
                            </span>
                          ) : (
                            <span className="text-[#64748b]">Thẳng ({book.tilt_angle_deg}°)</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[#64748b]">
                          [{book.bbox.join(', ')}]
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default ShelfCameraTest

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Camera, CheckCircle2, Pause, Play, RefreshCw, ScanSearch, ShieldAlert } from 'lucide-react'
import {
  inspectRobotShelf,
  type ShelfInspectionResult,
} from '@/features/maps/api/runtimeApi'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import type { RobotSummaryRecord } from '@/features/robots/types/robotAdmin'
import RealtimeCamera from '@/features/maps/components/RealtimeCamera'

function ShelfCameraTest() {
  const [robot, setRobot] = useState<RobotSummaryRecord | null>(null)
  const [loadingRuntime, setLoadingRuntime] = useState(true)
  const [liveDetect, setLiveDetect] = useState(true)
  const [inspecting, setInspecting] = useState(false)
  const [result, setResult] = useState<ShelfInspectionResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inFlightRef = useRef(false)

  const loadRuntime = useCallback(async () => {
    setLoadingRuntime(true)
    try {
      const list = await robotAdminApi.listRobots({ provisioningState: 'ACTIVE' })
      const preferred = list.find((r) => r.connection_state === 'ONLINE') ?? list[0] ?? null
      setRobot(preferred)
    } catch {
      setRobot(null)
    } finally {
      setLoadingRuntime(false)
    }
  }, [])

  useEffect(() => {
    void loadRuntime()
  }, [loadRuntime])

  const connected = Boolean(robot && robot.connection_state === 'ONLINE')

  const runSingleInspect = useCallback(async () => {
    if (inFlightRef.current || !robot) return
    inFlightRef.current = true
    setInspecting(true)
    try {
      const data = await inspectRobotShelf(robot.id, true)
      if (data.status !== 'ok') {
        setError(data.message ?? 'Không thể phân tích khung hình từ camera robot.')
      } else {
        setError(null)
        setResult(data)
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as { message?: string })?.message ||
        'Lỗi kết nối tới Robot khi phân tích kệ.'
      setError(msg)
      setLiveDetect(false)
    } finally {
      inFlightRef.current = false
      setInspecting(false)
    }
  }, [robot])

  // Continuous realtime loop: trigger next frame ~250ms after previous completes
  useEffect(() => {
    if (!connected || !liveDetect) return
    let cancelled = false
    let timerId: number | undefined

    const loop = async () => {
      if (cancelled) return
      await runSingleInspect()
      if (!cancelled) {
        timerId = window.setTimeout(() => {
          void loop()
        }, 250)
      }
    }

    void loop()
    return () => {
      cancelled = true
      if (timerId !== undefined) window.clearTimeout(timerId)
    }
  }, [connected, liveDetect, runSingleInspect])

  const books = result?.books ?? []
  const summary = result?.summary

  return (
    <div className="min-h-full bg-[#f4f5f8] p-5 md:p-6">
      <div className="mx-auto max-w-[1440px] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#17181c]">Camera Nhận Diện Kệ Sách (Realtime)</h1>
            <p className="text-xs text-[#64748b]">
              Tự động nhận diện liên tục Tầng 1/2, khung sách, độ nghiêng, mã QR và sách thiếu QR trực tiếp từ camera Robot.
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

            <button
              type="button"
              disabled={!connected}
              onClick={() => setLiveDetect((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-semibold shadow-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                liveDetect
                  ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'bg-primary text-white hover:bg-primary/90'
              }`}
            >
              {liveDetect ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {liveDetect ? 'Tạm dừng Realtime' : 'Bật Detect Realtime'}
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

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,1fr)]">
          {/* Unified Realtime Detection Feed */}
          <div className="rounded-lg border border-[#d9dce5] bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#596174]">
                <ScanSearch className="h-4 w-4 text-primary" />
                Luồng Nhận Diện Trực Tiếp
              </span>
              <div className="flex items-center gap-2">
                {result?.tiers && (
                  <span className="font-mono text-[11px] text-[#64748b]">
                    Divider y={result.tiers.divider_y} ({result.tiers.divider_source})
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    !connected
                      ? 'bg-[#f1f5f9] text-[#64748b]'
                      : liveDetect
                        ? 'bg-[#dcfce7] text-[#15803d]'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      !connected
                        ? 'bg-[#94a3b8]'
                        : liveDetect
                          ? 'animate-pulse bg-[#16a34a]'
                          : 'bg-amber-500'
                    }`}
                  />
                  {!connected ? 'Robot Offline' : liveDetect ? 'DETECT REALTIME' : 'Tạm dừng'}
                </span>
              </div>
            </div>

            {liveDetect && result?.image_base64 ? (
              <div className="overflow-hidden rounded-md border border-[#e2e8f0] bg-[#0f172a]">
                <img
                  src={`data:image/jpeg;base64,${result.image_base64}`}
                  alt="Nhận diện kệ sách realtime"
                  className="h-auto w-full object-contain"
                />
              </div>
            ) : (
              <div>
                <RealtimeCamera
                  runtimeId={robot?.id ?? ''}
                  connected={connected}
                  mappingActive={false}
                  scanActive={inspecting || liveDetect}
                  title="Camera Robot"
                  activityLabel={liveDetect ? 'Đang khởi động nhận diện realtime...' : 'Đang phát video gốc'}
                />
              </div>
            )}
          </div>

          {/* Right column: Summary & Detected Books List */}
          <div className="space-y-4 rounded-lg border border-[#d9dce5] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#596174]">
                <Camera className="h-4 w-4 text-primary" />
                Kết quả nhận diện theo thời gian thực
              </span>
              {result?.sequence !== undefined && (
                <span className="font-mono text-[11px] text-[#64748b]">Frame #{result.sequence}</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
                <p className="text-[11px] text-[#64748b]">Tổng số sách</p>
                <p className="mt-0.5 text-lg font-bold text-[#17181c]">{summary?.total_books ?? 0}</p>
              </div>
              <div className="rounded-md border border-[#bbf7d0] bg-[#f0fdf4] p-2.5">
                <p className="text-[11px] text-[#15803d]">Đọc được QR</p>
                <p className="mt-0.5 text-lg font-bold text-[#15803d]">{summary?.ok_count ?? 0}</p>
              </div>
              <div className="rounded-md border border-[#fecaca] bg-[#fef2f2] p-2.5">
                <p className="text-[11px] text-[#b91c1c]">Thiếu QR</p>
                <p className="mt-0.5 text-lg font-bold text-[#b91c1c]">{summary?.missing_qr_count ?? 0}</p>
              </div>
              <div className="rounded-md border border-[#fde68a] bg-[#fffbeb] p-2.5">
                <p className="text-[11px] text-[#b45309]">Bị nghiêng</p>
                <p className="mt-0.5 text-lg font-bold text-[#b45309]">{summary?.tilted_count ?? 0}</p>
              </div>
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
                <p className="text-[11px] text-[#64748b]">Tầng 2 (Trên)</p>
                <p className="mt-0.5 text-lg font-bold text-[#17181c]">{summary?.tier_2_count ?? 0}</p>
              </div>
              <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
                <p className="text-[11px] text-[#64748b]">Tầng 1 (Dưới)</p>
                <p className="mt-0.5 text-lg font-bold text-[#17181c]">{summary?.tier_1_count ?? 0}</p>
              </div>
            </div>

            <div className="max-h-[420px] overflow-y-auto rounded-md border border-[#e2e8f0]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#f8fafc] text-[11px] font-bold uppercase text-[#596174]">
                  <tr>
                    <th className="px-2.5 py-2">#</th>
                    <th className="px-2.5 py-2">Tầng</th>
                    <th className="px-2.5 py-2">Mã QR</th>
                    <th className="px-2.5 py-2">Trạng thái</th>
                    <th className="px-2.5 py-2">Nghiêng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e8f0] bg-white">
                  {books.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-[#64748b]">
                        {connected
                          ? 'Đưa camera hướng vào kệ sách để xem kết quả realtime...'
                          : 'Robot hiện đang offline.'}
                      </td>
                    </tr>
                  ) : (
                    books.map((book) => (
                      <tr key={`${book.book_index}-${book.level_number}`}>
                        <td className="px-2.5 py-2 font-semibold text-[#17181c]">{book.book_index}</td>
                        <td className="px-2.5 py-2">
                          <span className="rounded bg-[#f1f5f9] px-1.5 py-0.5 font-semibold text-[#334155]">
                            T{book.level_number}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 font-mono font-medium text-[#17181c]">
                          {book.qr_code ?? '—'}
                        </td>
                        <td className="px-2.5 py-2">
                          {book.status === 'MISSING_QR' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                              <AlertTriangle className="h-3 w-3" />
                              Thiếu QR
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              OK
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          {book.is_tilted ? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              {book.tilt_angle_deg}°
                            </span>
                          ) : (
                            <span className="text-[#64748b]">Thẳng</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ShelfCameraTest

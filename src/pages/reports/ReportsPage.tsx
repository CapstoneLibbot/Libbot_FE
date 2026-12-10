import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ClipboardList, EyeOff, FileBarChart, Image as ImageIcon, MapPin, Maximize2, RefreshCw, Route, X } from 'lucide-react'
import { apiClient } from '@/features/maps/api/runtimeApi'
import LiveOccupancyMap, { type OccupancyMarkerOverlay } from '@/features/maps/components/LiveOccupancyMap'
import type { LiveOccupancyGrid } from '@/features/maps/types/runtime'
import { formatProjectDateTime } from '@/lib/dateTime'
import {
  reportApi,
  type InventoryReportDetail,
  type InventoryReportListItem,
  type PatrolReportDetail,
  type PatrolReportListItem,
  type PatrolReportObservationItem,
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
          if (active) setInventoryReports(result)
        })
      : reportApi.getPatrolReports(page, pageSize).then((result) => {
          if (active) setPatrolReports(result)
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
    <table className="w-full min-w-[900px] text-left text-sm">
      <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]"><tr>
        <th className="px-4 py-3 font-medium">Ngày tạo</th><th className="px-4 py-3 font-medium">Nhiệm vụ</th><th className="px-4 py-3 font-medium">Phạm vi</th>
        <th className="px-4 py-3 text-right font-medium">Đã quét</th><th className="px-4 py-3 text-right font-medium">Đúng vị trí</th><th className="px-4 py-3 text-right font-medium">Sai vị trí</th><th className="px-4 py-3 text-right font-medium">Thiếu</th><th className="px-4 py-3 text-right font-medium">Chi tiết</th>
      </tr></thead>
      <tbody className="divide-y divide-[#edf0f4]">
        {reports.map((report) => <tr key={report.reportId} className="hover:bg-[#fafafd]">
          <td className="whitespace-nowrap px-4 py-3">{formatProjectDateTime(report.createdAtUtc)}</td>
          <td className="px-4 py-3"><p className="max-w-56 truncate font-medium">{report.jobName || 'Nhiệm vụ kiểm kê'}</p><p className="mt-0.5 font-mono text-[10px] text-[#687386]">{report.jobId}</p></td>
          <td className="px-4 py-3">{report.scopeType}</td>
          <td className="px-4 py-3 text-right">{report.totalBooksScanned}</td><td className="px-4 py-3 text-right text-emerald-700">{report.totalAvailable}</td>
          <td className="px-4 py-3 text-right text-rose-700">{report.totalMisplaced}</td><td className="px-4 py-3 text-right">{report.totalMissing}</td>
          <td className="px-4 py-3 text-right"><button type="button" onClick={() => onOpen(report.reportId)} className="font-semibold text-primary hover:underline">Xem</button></td>
        </tr>)}
      </tbody>
    </table>
  </div>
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
        <th className="px-4 py-3 font-medium">Ngày tạo</th><th className="px-4 py-3 font-medium">Nhiệm vụ</th><th className="px-4 py-3 font-medium">Trạng thái</th><th className="px-4 py-3 text-right font-medium">Chi tiết</th>
      </tr></thead>
      <tbody className="divide-y divide-[#edf0f4]">
        {reports.map((report) => <tr key={report.reportId} className="hover:bg-[#fafafd]">
          <td className="whitespace-nowrap px-4 py-3">{formatProjectDateTime(report.createdAtUtc)}</td>
          <td className="px-4 py-3"><p className="max-w-72 truncate font-medium">{report.jobName || 'Nhiệm vụ tuần tra'}</p><p className="mt-0.5 font-mono text-[10px] text-[#687386]">{report.jobId}</p></td>
          <td className="px-4 py-3"><StatusBadge status={report.status} /></td>
          <td className="px-4 py-3 text-right"><button type="button" onClick={() => onOpen(report.reportId)} className="font-semibold text-primary hover:underline">Xem</button></td>
        </tr>)}
      </tbody>
    </table>
  </div>
}

export function InventoryReportView({ report }: { report: InventoryReportDetail }) {
  return <>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e6eb] px-5 py-4">
      <div><h2 className="text-base font-semibold">Chi tiết báo cáo kiểm kê</h2><p className="mt-1 font-mono text-[10px] text-[#687386]">Report {report.reportId} · Job {report.jobId}</p></div>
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
      <div className="flex items-center justify-between px-5 py-3"><h3 className="text-sm font-semibold">Chi tiết từng mã sách</h3><span className={mutedClass}>{report.details.length} dòng</span></div>
      {report.details.length === 0
        ? <p className="px-5 pb-5 text-sm text-[#687386]">Báo cáo này chưa có dữ liệu chi tiết từng mã sách.</p>
        : <div className="overflow-x-auto border-t border-[#edf0f4]">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]"><tr><th className="px-5 py-3 font-medium">Mã QR</th><th className="px-4 py-3 font-medium">Kết quả</th><th className="px-4 py-3 font-medium">Vị trí dự kiến</th><th className="px-4 py-3 font-medium">Vị trí phát hiện</th></tr></thead>
            <tbody className="divide-y divide-[#edf0f4]">
              {report.details.map((detail) => <tr key={detail.id}>
                <td className="px-5 py-3 font-mono text-xs">{detail.qrCode || 'Không đọc được QR'}</td>
                <td className="px-4 py-3"><StatusBadge status={detail.status} /></td>
                <td className="px-4 py-3">{shelfLabel(detail.expectedShelf, detail.expectedLevelNumber)}</td>
                <td className="px-4 py-3">{shelfLabel(detail.detectedShelf, detail.detectedLevelNumber)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>}
    </div>
  </>
}

export function PatrolReportView({ report }: { report: PatrolReportDetail }) {
  const summary = report.data?.summary
  const paths = report.data?.paths ?? []
  const initialObservations = report.data?.observations ?? []
  const images = report.data?.images ?? []

  const [observations, setObservations] = useState<PatrolReportObservationItem[]>(initialObservations)
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null)
  const [resolvingId, setResolvingId] = useState<string | null>(null)
  const [mapGrid, setMapGrid] = useState<LiveOccupancyGrid | null>(null)

  useEffect(() => {
    setObservations(report.data?.observations ?? [])
  }, [report])

  useEffect(() => {
    let active = true
    const candidates = (report.data?.observations ?? []).filter(
      (obs) => obs.evidence_id && (obs.upload_status === 'UPLOADED' || obs.object_key),
    )
    if (candidates.length === 0) return

    Promise.all(
      candidates.map(async (obs) => {
        const eid = obs.evidence_id!
        try {
          const res = await reportApi.getPatrolEvidenceDownloadUrl(eid, report.jobId)
          const url = res.downloadUrl ?? res.url
          return url ? ([eid, url] as const) : null
        } catch {
          return null
        }
      }),
    ).then((entries) => {
      if (!active) return
      const next: Record<string, string> = {}
      for (const entry of entries) {
        if (entry) next[entry[0]] = entry[1]
      }
      setImageUrls(next)
    })
    return () => { active = false }
  }, [report.jobId, report.data?.observations])

  useEffect(() => {
    const mapId = summary?.map_id
    if (!mapId) {
      setMapGrid(null)
      return
    }
    let active = true
    apiClient
      .get<{
        width: number
        height: number
        data: { format?: string; resolution?: number; origin?: unknown; cells?: unknown; timestamp?: string } | null
      }>(`/api/maps/${encodeURIComponent(mapId)}`)
      .then((res) => {
        if (!active) return
        const m = res.data
        const origin = m.data?.origin
        const cells = m.data?.cells
        if (
          m.data?.format === 'occupancy-grid-v1' &&
          Number.isInteger(m.width) && m.width > 0 &&
          Number.isInteger(m.height) && m.height > 0 &&
          typeof m.data.resolution === 'number' && m.data.resolution > 0 &&
          Array.isArray(origin) && origin.length >= 3 &&
          Array.isArray(cells) && cells.length === m.width * m.height
        ) {
          setMapGrid({
            timestamp: m.data.timestamp ?? '',
            width: m.width,
            height: m.height,
            resolution: m.data.resolution,
            originX: Number(origin[0]),
            originY: Number(origin[1]),
            originYaw: Number(origin[2]),
            data: cells as number[],
          })
        }
      })
      .catch(() => {
        if (active) setMapGrid(null)
      })
    return () => { active = false }
  }, [summary?.map_id])

  const markers = useMemo<OccupancyMarkerOverlay[]>(() => {
    const result: OccupancyMarkerOverlay[] = []
    observations.forEach((obs, index) => {
      const pose = obs.object_pose ?? obs.robot_pose
      if (!pose || typeof pose.x !== 'number' || typeof pose.y !== 'number') return
      const cat = (obs.category ?? 'OBSERVATION').toUpperCase()
      const color = cat === 'FALLEN_BOOK'
        ? '#e11d48'
        : cat === 'OBSTACLE_BLOCKING' || cat === 'OBSTACLE'
          ? '#dc2626'
          : cat === 'OBSTACLE_AVOIDED'
            ? '#d97706'
            : '#4f46e5'
      result.push({
        id: obs.evidence_id || `obs-${index}`,
        x: pose.x,
        y: pose.y,
        label: `${cat}${obs.qr_code ? ` (${obs.qr_code})` : ''}`,
        color,
      })
    })
    return result
  }, [observations])

  async function handleResolve(evidenceId: string, nextStatus: 'RESOLVED' | 'IGNORED') {
    setResolvingId(evidenceId)
    try {
      await reportApi.resolvePatrolObservation(report.reportId, evidenceId, nextStatus)
      setObservations((prev) =>
        prev.map((obs) => (obs.evidence_id === evidenceId ? { ...obs, resolution_status: nextStatus } : obs)),
      )
    } catch {
      // Keep UI responsive if resolve fails
    } finally {
      setResolvingId(null)
    }
  }

  const fallenBooks = summary?.anomaly_counts?.fallen_books
    ?? observations.filter((o) => o.category === 'FALLEN_BOOK').length
  const avoidedObstacles = summary?.anomaly_counts?.obstacles_avoided
    ?? observations.filter((o) => o.category === 'OBSTACLE_AVOIDED').length
  const blockingObstacles = summary?.anomaly_counts?.obstacles_blocking
    ?? observations.filter((o) => o.category === 'OBSTACLE_BLOCKING' || o.category === 'OBSTACLE').length
  const coveragePct = typeof summary?.coverage_percent === 'number'
    ? `${summary.coverage_percent.toFixed(0)}%`
    : '—'
  const pathProgress = summary?.planned_paths
    ? `${summary.covered_paths ?? 0}/${summary.planned_paths}`
    : `${paths.filter((p) => p.status === 'COVERED').length}/${paths.length || 0}`

  return <>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e6eb] px-5 py-4">
      <div>
        <h2 className="text-base font-semibold">Chi tiết báo cáo tuần tra</h2>
        <p className="mt-1 font-mono text-[10px] text-[#687386]">
          Report {report.reportId} · Job {report.jobId}
          {summary?.map_name ? ` · ${summary.map_name}` : ''}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {typeof summary?.battery_start_pct === 'number' && typeof summary?.battery_end_pct === 'number' && (
          <span className="text-xs text-[#596174]">
            Pin: {summary.battery_start_pct.toFixed(0)}% → {summary.battery_end_pct.toFixed(0)}%
          </span>
        )}
        <StatusBadge status={report.status} />
        <span className="text-xs text-[#596174]">{formatProjectDateTime(report.createdAtUtc)}</span>
      </div>
    </header>

    <div className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
      <Metric label="Độ phủ tuyến" value={coveragePct} tone="green" />
      <Metric label="Chặng hoàn tất" value={pathProgress} />
      <Metric label="Quãng đường" value={typeof summary?.total_distance_m === 'number' ? `${summary.total_distance_m.toFixed(1)} m` : '—'} />
      <Metric label="Thời gian" value={typeof summary?.duration_sec === 'number' ? `${Math.round(summary.duration_sec)}s` : '—'} />
      <Metric label="Sách rớt" value={fallenBooks} tone={fallenBooks > 0 ? 'red' : undefined} />
      <Metric label="Vật cản (né / kẹt)" value={`${avoidedObstacles} / ${blockingObstacles}`} tone={blockingObstacles > 0 ? 'red' : undefined} />
    </div>

    {paths.length > 0 && (
      <div className="border-t border-[#e4e6eb]">
        <div className="flex items-center justify-between px-5 py-3">
          <h3 className="text-sm font-semibold">Chi tiết lộ trình theo chặng</h3>
          <span className={mutedClass}>{paths.length} chặng</span>
        </div>
        <div className="overflow-x-auto border-t border-[#edf0f4]">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]">
              <tr>
                <th className="px-5 py-3 font-medium">Chặng</th>
                <th className="px-4 py-3 font-medium">Lộ trình</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Quãng đường</th>
                <th className="px-4 py-3 font-medium">Thời gian</th>
                <th className="px-4 py-3 font-medium">Vật cản né</th>
                <th className="px-4 py-3 font-medium">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f4]">
              {paths.map((p, index) => (
                <tr key={p.path_id || index}>
                  <td className="px-5 py-3 font-mono text-xs">{p.path_id || `P${index + 1}`}</td>
                  <td className="px-4 py-3">{p.from_endpoint_name || '—'} → {p.to_endpoint_name || '—'}</td>
                  <td className="px-4 py-3"><StatusBadge status={p.status || 'UNKNOWN'} /></td>
                  <td className="px-4 py-3">{typeof p.actual_distance_m === 'number' ? `${p.actual_distance_m.toFixed(2)} m` : '—'}</td>
                  <td className="px-4 py-3">{typeof p.duration_sec === 'number' ? `${Math.round(p.duration_sec)}s` : '—'}</td>
                  <td className="px-4 py-3">{p.avoided_obstacles_count ?? 0}</td>
                  <td className="px-4 py-3 text-xs text-[#687386]">{p.failure_message || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )}

    {mapGrid && markers.length > 0 && (
      <div className="border-t border-[#e4e6eb] p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <MapPin className="h-4 w-4 text-rose-600" />
            Vị trí sự cố trên bản đồ
          </h3>
          <span className={mutedClass}>Click vào quan sát bên dưới để định vị trên bản đồ</span>
        </div>
        <div className="h-[320px] w-full overflow-hidden border border-[#e4e6eb] bg-[#f8fafc]">
          <LiveOccupancyMap
            grid={mapGrid}
            markers={markers}
            selectedMarkerId={selectedEvidenceId}
            onMarkerSelect={(id) => setSelectedEvidenceId(id)}
          />
        </div>
      </div>
    )}

    <div className="border-t border-[#e4e6eb]">
      <div className="flex items-center justify-between px-5 py-3">
        <h3 className="text-sm font-semibold">Các quan sát & Ảnh bằng chứng</h3>
        <span className={mutedClass}>{observations.length} quan sát · {images.length} ảnh</span>
      </div>
      {observations.length === 0
        ? <p className="px-5 pb-5 text-sm text-[#687386]">Báo cáo này chưa ghi nhận quan sát nào.</p>
        : <div className="overflow-x-auto border-t border-[#edf0f4]">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="bg-[#fafafd] text-xs uppercase text-[#687386]">
              <tr>
                <th className="px-5 py-3 font-medium">Ảnh</th>
                <th className="px-4 py-3 font-medium">Loại phát hiện</th>
                <th className="px-4 py-3 font-medium">Mô tả / Mã QR</th>
                <th className="px-4 py-3 font-medium">Vị trí (x, y)</th>
                <th className="px-4 py-3 font-medium">Độ tin cậy</th>
                <th className="px-4 py-3 font-medium">Thời gian</th>
                <th className="px-4 py-3 font-medium">Xử lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f4]">
              {observations.map((item, index) => {
                const eid = item.evidence_id || `obs-${index}`
                const thumbUrl = item.evidence_id ? imageUrls[item.evidence_id] : undefined
                const pose = item.object_pose ?? item.robot_pose
                const isSelected = selectedEvidenceId === eid
                const resStatus = (item.resolution_status || 'OPEN').toUpperCase()
                return (
                  <tr
                    key={eid}
                    onClick={() => setSelectedEvidenceId(eid)}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-indigo-50/60' : 'hover:bg-[#fafafd]'}`}
                  >
                    <td className="px-5 py-3">
                      {thumbUrl ? (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setLightboxUrl(thumbUrl) }}
                          className="group relative h-12 w-16 overflow-hidden border border-[#d9dce5] bg-[#f8fafc]"
                          title="Phóng to ảnh"
                        >
                          <img src={thumbUrl} alt={item.category || 'Evidence'} className="h-full w-full object-cover" />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                            <Maximize2 className="h-3.5 w-3.5 text-white" />
                          </span>
                        </button>
                      ) : (
                        <div className="flex h-12 w-16 items-center justify-center border border-dashed border-[#d9dce5] bg-[#fafafd] text-[#9aa3b2]">
                          <ImageIcon className="h-4 w-4" />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={item.category || 'OBSERVATION'} /></td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#17181c]">{item.message || item.object_label || item.classification_error || '—'}</p>
                      {item.qr_code && <p className="mt-0.5 font-mono text-xs text-indigo-700">QR: {item.qr_code}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#596174]">
                      {pose ? `(${pose.x.toFixed(2)}, ${pose.y.toFixed(2)})` : '—'}
                    </td>
                    <td className="px-4 py-3">{typeof item.confidence === 'number' ? `${(item.confidence * 100).toFixed(0)}%` : '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{formatProjectDateTime(item.observed_at_utc || item.observed_at)}</td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={resStatus} />
                        {item.evidence_id && resStatus === 'OPEN' && (
                          <>
                            <button
                              type="button"
                              disabled={resolvingId === item.evidence_id}
                              onClick={() => handleResolve(item.evidence_id!, 'RESOLVED')}
                              className="inline-flex h-7 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                              title="Đánh dấu đã xử lý"
                            >
                              <Check className="h-3 w-3" /> Xong
                            </button>
                            <button
                              type="button"
                              disabled={resolvingId === item.evidence_id}
                              onClick={() => handleResolve(item.evidence_id!, 'IGNORED')}
                              className="inline-flex h-7 items-center gap-1 rounded border border-[#d9dce5] bg-white px-2 text-xs font-medium text-[#596174] hover:bg-[#fafafd] disabled:opacity-50"
                              title="Bỏ qua"
                            >
                              <EyeOff className="h-3 w-3" /> Bỏ qua
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>}
    </div>

    {lightboxUrl && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        onClick={() => setLightboxUrl(null)}
      >
        <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute -right-3 -top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#17181c] shadow"
            aria-label="Đóng ảnh"
          >
            <X className="h-4 w-4" />
          </button>
          <img src={lightboxUrl} alt="Patrol evidence" className="max-h-[85vh] rounded border border-white/20 object-contain" />
        </div>
      </div>
    )}
  </>
}

function Metric({ label, value, tone }: { label: string; value: number | string; tone?: 'green' | 'red' }) {
  const valueColor = tone === 'green' ? 'text-emerald-700' : tone === 'red' ? 'text-rose-700' : 'text-[#17181c]'
  return <div className="border border-[#e4e6eb] bg-[#fcfcfd] px-4 py-3"><p className="text-xs text-[#687386]">{label}</p><p className={`mt-1 text-xl font-semibold ${valueColor}`}>{value}</p></div>
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase()
  const className = normalized === 'COMPLETED' || normalized === 'AVAILABLE' || normalized === 'VERIFIED' || normalized === 'COVERED' || normalized === 'RESOLVED'
    ? 'bg-emerald-50 text-emerald-700'
    : normalized === 'PARTIAL' || normalized === 'MISSING' || normalized === 'UNKNOWN' || normalized === 'OBSTACLE_AVOIDED' || normalized === 'OPEN'
      ? 'bg-amber-50 text-amber-800'
      : normalized === 'MISPLACED' || normalized === 'FAILED' || normalized === 'AMBIGUOUS' || normalized === 'FALLEN_BOOK' || normalized === 'OBSTACLE_BLOCKING' || normalized === 'SKIPPED'
        ? 'bg-rose-50 text-rose-700'
        : 'bg-slate-100 text-slate-700'
  return <span className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold ${className}`}>
    {normalized === 'MISPLACED' || normalized === 'FAILED' ? <AlertTriangle className="h-3 w-3" /> : null}{status}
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

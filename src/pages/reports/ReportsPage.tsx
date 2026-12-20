import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  FileBarChart,
  History,
  Route,
  Search,
} from 'lucide-react'
import { formatProjectDateTime } from '@/lib/dateTime'
import {
  reportApi,
  type InventoryReportListItem,
  type JobHistoryPage,
  type PatrolReportListItem,
  type ReportPage,
} from '@/lib/reportApi'
import { mapAdminApi } from '@/features/maps/api/mapAdminApi'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import type {
  FloorMapSummary,
  FloorOption,
  RobotSummaryRecord,
} from '@/features/robots/types/robotAdmin'
import { JobProgressModal } from '@/features/operations/components/JobProgressModal'
import type { SnapshotJob } from '@/features/operations/operationsApi'
import { JOB_STATUS_META, getMetaLabel } from '@/shared/constants/libbotLabels'

type ReportTab = 'inventory' | 'patrol' | 'jobs'
const PAGE_SIZE = 20

function ReportsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const tab: ReportTab =
    rawTab === 'patrol' || rawTab === 'jobs' ? rawTab : 'inventory'

  const [page, setPage] = useState(1)
  const [floors, setFloors] = useState<FloorOption[]>([])
  const [maps, setMaps] = useState<FloorMapSummary[]>([])
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])

  // Server-side filters
  const [floorId, setFloorId] = useState('')
  const [mapId, setMapId] = useState('')
  const [robotId, setRobotId] = useState('')
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const [inventoryReports, setInventoryReports] =
    useState<ReportPage<InventoryReportListItem> | null>(null)
  const [patrolReports, setPatrolReports] =
    useState<ReportPage<PatrolReportListItem> | null>(null)
  const [jobsPage, setJobsPage] = useState<JobHistoryPage | null>(null)
  const [selectedJob, setSelectedJob] = useState<SnapshotJob | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([mapAdminApi.listFloors(), robotAdminApi.listRobots()])
      .then(([floorList, robotList]) => {
        setFloors(floorList)
        setRobots(Array.isArray(robotList) ? robotList : [])
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!floorId) {
      setMaps([])
      setMapId('')
      return
    }
    mapAdminApi
      .listFloorMaps(floorId)
      .then((list) => setMaps(list))
      .catch(() => setMaps([]))
  }, [floorId])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    const fromUtc = fromDate ? new Date(`${fromDate}T00:00:00Z`).toISOString() : undefined
    const toUtc = toDate ? new Date(`${toDate}T23:59:59Z`).toISOString() : undefined
    const baseFilters = {
      robotId: robotId || undefined,
      mapId: mapId || undefined,
      floorId: floorId || undefined,
      fromUtc,
      toUtc,
    }

    try {
      if (tab === 'inventory') {
        const res = await reportApi.getInventoryReports(page, PAGE_SIZE, baseFilters)
        setInventoryReports(res)
      } else if (tab === 'patrol') {
        const res = await reportApi.getPatrolReports(page, PAGE_SIZE, baseFilters)
        setPatrolReports(res)
      } else {
        const res = await reportApi.getJobsHistory(page, PAGE_SIZE, {
          ...baseFilters,
          status: status || undefined,
          search: search || undefined,
        })
        setJobsPage(res)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu báo cáo.')
    } finally {
      setLoading(false)
    }
  }, [tab, page, floorId, mapId, robotId, status, search, fromDate, toDate])

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData()
    }, 150)
    return () => clearTimeout(t)
  }, [loadData])

  const changeTab = (nextTab: ReportTab) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
    setPage(1)
  }

  const totalCount =
    tab === 'inventory'
      ? inventoryReports?.total ?? 0
      : tab === 'patrol'
        ? patrolReports?.total ?? 0
        : jobsPage?.totalCount ?? 0
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  return (
    <main className="min-h-full bg-[#f8f9fc] p-6 text-slate-900">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileBarChart className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Nhiệm vụ &amp; Báo cáo</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                Tra cứu báo cáo kiểm kê sách, ảnh tuần tra và lịch sử vận hành robot.
              </p>
            </div>
          </div>
        </header>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-slate-200">
          {[
            { key: 'inventory', label: 'Kiểm kê sách', icon: ClipboardCheck },
            { key: 'patrol', label: 'Tuần tra thư viện', icon: Route },
            { key: 'jobs', label: 'Lịch sử nhiệm vụ', icon: History },
          ].map((item) => {
            const Icon = item.icon
            const active = tab === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => changeTab(item.key as ReportTab)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'border-primary text-primary'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            )
          })}
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2 lg:grid-cols-6">
          <select
            value={floorId}
            onChange={(e) => {
              setFloorId(e.target.value)
              setPage(1)
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="">Tất cả tầng</option>
            {floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>

          <select
            value={mapId}
            onChange={(e) => {
              setMapId(e.target.value)
              setPage(1)
            }}
            disabled={!floorId}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 disabled:bg-slate-50"
          >
            <option value="">Tất cả bản đồ</option>
            {maps.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <select
            value={robotId}
            onChange={(e) => {
              setRobotId(e.target.value)
              setPage(1)
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="">Tất cả robot</option>
            {robots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value)
              setPage(1)
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700"
            aria-label="Từ ngày"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value)
              setPage(1)
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700"
            aria-label="Đến ngày"
          />

          {tab === 'jobs' ? (
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                setPage(1)
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="Running">Đang thực hiện</option>
              <option value="Pending">Đang chờ</option>
              <option value="Completed">Hoàn thành</option>
              <option value="Cancelled">Đã hủy</option>
              <option value="Failed">Thất bại</option>
            </select>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFloorId('')
                setMapId('')
                setRobotId('')
                setFromDate('')
                setToDate('')
                setPage(1)
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        {tab === 'jobs' && (
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Tìm tên nhiệm vụ..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Content Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">Đang tải dữ liệu...</div>
          ) : tab === 'inventory' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Nhiệm vụ kiểm kê</th>
                    <th className="px-4 py-3">Số kệ</th>
                    <th className="px-4 py-3">Đủ sách</th>
                    <th className="px-4 py-3">Thiếu / Sai vị trí</th>
                    <th className="px-4 py-3">Sách nghiêng</th>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(inventoryReports?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        Chưa có báo cáo kiểm kê phù hợp.
                      </td>
                    </tr>
                  ) : (
                    inventoryReports!.items.map((item) => (
                      <tr key={item.reportId} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {item.jobName || 'Kiểm kê thư viện'}
                        </td>
                        <td className="px-4 py-3">{item.totalShelves}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">
                          {item.totalAvailable}/{item.totalBooksScanned}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="text-rose-600">Thiếu: {item.totalMissing}</span> •{' '}
                          <span className="text-amber-600">Sai: {item.totalMisplaced}</span>
                        </td>
                        <td className="px-4 py-3 text-amber-700">{item.totalTilted ?? 0}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatProjectDateTime(item.createdAtUtc)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => navigate(`/reports/inventory/${item.reportId}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Xem chi tiết
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : tab === 'patrol' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Nhiệm vụ tuần tra</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(patrolReports?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                        Chưa có báo cáo tuần tra phù hợp.
                      </td>
                    </tr>
                  ) : (
                    patrolReports!.items.map((item) => (
                      <tr key={item.reportId} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {item.jobName || 'Tuần tra thư viện'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">{item.status}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatProjectDateTime(item.createdAtUtc)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => navigate(`/reports/patrol/${item.reportId}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Xem ảnh tuần tra
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Tên nhiệm vụ</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Thời gian tạo</th>
                    <th className="px-4 py-3 text-right">Tiến độ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(jobsPage?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                        Chưa có nhiệm vụ nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    jobsPage!.items.map((job) => {
                      const meta = getMetaLabel(JOB_STATUS_META, job.status)
                      return (
                        <tr key={job.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900">{job.name}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.toneClass}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {formatProjectDateTime(job.createdAtUtc)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedJob({
                                  id: job.id,
                                  name: job.name,
                                  status: job.status,
                                  priority: 0,
                                  robotId: job.robotId ?? '',
                                  mapId: job.mapId,
                                  workflowId: job.workflowId ?? '',
                                  createdAt: job.createdAtUtc,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Xem từng bước
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Trang {page} / {pageCount} ({totalCount} kết quả)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 bg-white p-1.5 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              className="rounded-lg border border-slate-200 bg-white p-1.5 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <JobProgressModal
        job={selectedJob}
        mapId={selectedJob?.mapId ?? mapId}
        onClose={() => setSelectedJob(null)}
        onCancelled={loadData}
      />
    </main>
  )
}

export default ReportsPage

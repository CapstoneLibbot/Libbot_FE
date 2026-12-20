import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  CheckSquare,
  Eye,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { operationsApi, type SnapshotJob } from '@/features/operations/operationsApi'
import { JobProgressModal } from '@/features/operations/components/JobProgressModal'
import { robotAdminApi } from '@/features/robots/api/robotAdminApi'
import { mapAdminApi } from '@/features/maps/api/mapAdminApi'
import { signalRClient } from '@/features/maps/services/signalRClient'
import type { RobotSummaryRecord } from '@/features/robots/types/robotAdmin'
import { JOB_STATUS_META, getMetaLabel } from '@/shared/constants/libbotLabels'

interface JobRow {
  id: string
  workflowId: string
  name: string
  description?: string | null
  status: string
  priority: string
  robotId?: string | null
  robotName?: string | null
  mapId?: string | null
  createdAtUtc: string
}

const STATUS_TABS = [
  { value: '', label: 'Tất cả' },
  { value: 'Pending', label: 'Đang chờ' },
  { value: 'Running', label: 'Đang thực hiện' },
  { value: 'Completed', label: 'Hoàn thành' },
  { value: 'Failed', label: 'Thất bại' },
  { value: 'Cancelled', label: 'Đã hủy' },
]

const PRIORITY_LABELS: Record<string, string> = {
  HIGH: 'Cao',
  NORMAL: 'Bình thường',
  LOW: 'Thấp',
}

function formatViDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false,
  })
}

export default function TaskList() {
  const navigate = useNavigate()
  const [jobs, setJobs] = useState<JobRow[]>([])
  const [robots, setRobots] = useState<RobotSummaryRecord[]>([])
  const [mapNames, setMapNames] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [statusFilter, setStatusFilter] = useState('')
  const [robotFilter, setRobotFilter] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)

  const [busyJobId, setBusyJobId] = useState<string | null>(null)
  const [selectedJob, setSelectedJob] = useState<SnapshotJob | null>(null)

  const loadJobs = useCallback(async () => {
    setError('')
    try {
      const res = await operationsApi.listJobs({
        page,
        pageSize: 15,
        status: statusFilter || undefined,
        robotId: robotFilter || undefined,
        search: search.trim() || undefined,
      })
      setJobs(res.items ?? [])
      setTotalPages(Math.max(1, res.totalPages || 1))
      setTotalCount(res.totalCount ?? 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách nhiệm vụ.')
    } finally {
      setLoading(false)
    }
  }, [page, statusFilter, robotFilter, search])

  useEffect(() => {
    void (async () => {
      try {
        const [robotList, floorList] = await Promise.all([
          robotAdminApi.listRobots(),
          mapAdminApi.listFloors(),
        ])
        setRobots(Array.isArray(robotList) ? robotList : [])
        const mapPairs = await Promise.all(
          floorList.map(async (f) => {
            const maps = await mapAdminApi.listFloorMaps(f.id).catch(() => [])
            return maps.map((m) => [m.id, `${f.name} — ${m.name}`] as const)
          }),
        )
        setMapNames(Object.fromEntries(mapPairs.flat()))
      } catch {
        // non-fatal metadata
      }
    })()
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadJobs()
    }, 150)
    return () => window.clearTimeout(timer)
  }, [loadJobs])

  useEffect(() => {
    let timer: number | null = null
    const off = signalRClient.subscribe('JobStatusChanged', () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(() => void loadJobs(), 400)
    })
    return () => {
      if (timer) window.clearTimeout(timer)
      off()
    }
  }, [loadJobs])

  const handleStartJob = async (job: JobRow) => {
    setBusyJobId(job.id)
    setError('')
    setNotice('')
    try {
      await operationsApi.startJob(job.id)
      setNotice(`Đã khởi chạy nhiệm vụ "${job.name}".`)
      await loadJobs()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể khởi chạy nhiệm vụ (kiểm tra robot đã trực tuyến và định vị chưa).',
      )
    } finally {
      setBusyJobId(null)
    }
  }

  const handleCancelJob = async (job: JobRow) => {
    setBusyJobId(job.id)
    setError('')
    setNotice('')
    try {
      await operationsApi.cancelJob(job.id, false)
      setNotice(`Đã gửi yêu cầu hủy "${job.name}".`)
      await loadJobs()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể hủy nhiệm vụ.')
    } finally {
      setBusyJobId(null)
    }
  }

  const openModal = (job: JobRow) => {
    setSelectedJob({
      id: job.id,
      name: job.name,
      status: job.status,
      priority: job.priority,
      robotId: job.robotId ?? undefined,
      mapId: job.mapId,
      createdAt: job.createdAtUtc,
    })
  }

  return (
    <div className="min-h-full bg-[#f8f9fc] p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <CheckSquare className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Nhiệm vụ</h1>
              <p className="text-xs text-slate-500">
                Tạo sẵn nhiệm vụ ở trạng thái chờ, khởi chạy khi sẵn sàng và theo dõi tiến độ từng bước.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/tasks/create')}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Tạo nhiệm vụ
          </button>
        </div>

        {/* Status Tabs + Search / Robot Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.value)
                  setPage(1)
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === tab.value
                    ? 'bg-primary text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Tìm tên nhiệm vụ..."
                className="h-8 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-primary"
              />
            </div>
            <select
              value={robotFilter}
              onChange={(e) => {
                setRobotFilter(e.target.value)
                setPage(1)
              }}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
            >
              <option value="">Tất cả robot</option>
              {robots.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
            {notice}
          </div>
        )}

        {/* Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tải danh sách nhiệm vụ...
            </div>
          ) : jobs.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500">
              Chưa có nhiệm vụ nào phù hợp bộ lọc.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Nhiệm vụ</th>
                  <th className="px-4 py-3">Robot</th>
                  <th className="px-4 py-3">Bản đồ</th>
                  <th className="px-4 py-3">Ưu tiên</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Tạo lúc</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((job) => {
                  const meta = getMetaLabel(JOB_STATUS_META, job.status)
                  const upper = job.status.toUpperCase()
                  const isPending = upper === 'PENDING' || upper === 'QUEUED'
                  const isRunning = upper === 'RUNNING' || upper === 'CANCELLING'
                  const busy = busyJobId === job.id

                  return (
                    <tr
                      key={job.id}
                      onClick={() => openModal(job)}
                      className="cursor-pointer transition hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3 font-medium text-slate-900">{job.name}</td>
                      <td className="px-4 py-3 text-slate-600">{job.robotName ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {job.mapId ? mapNames[job.mapId] ?? 'Đã gán bản đồ' : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {PRIORITY_LABELS[job.priority?.toUpperCase()] ?? job.priority}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.toneClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatViDateTime(job.createdAtUtc)}
                      </td>
                      <td
                        className="px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {isPending && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleStartJob(job)}
                              className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-primary/90 disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Play className="h-3 w-3" />
                              )}
                              Chạy
                            </button>
                          )}
                          {(isPending || isRunning) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCancelJob(job)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              Hủy
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openModal(job)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" />
                            Chi tiết
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {/* Pagination */}
          {totalCount > 0 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
              <span>
                Hiển thị {jobs.length} / {totalCount} nhiệm vụ
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  Trước
                </button>
                <span>
                  Trang {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <JobProgressModal
        job={selectedJob}
        mapId={selectedJob?.mapId ?? ''}
        onClose={() => setSelectedJob(null)}
        onCancelled={loadJobs}
      />
    </div>
  )
}

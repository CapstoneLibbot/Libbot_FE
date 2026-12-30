import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, Loader2, Pencil, Play, Plus, Power, Search, Trash2 } from 'lucide-react'
import {
  deleteScheduleInApi,
  getSchedulesFromApi,
  runScheduleNowInApi,
  toggleScheduleInApi,
  type WorkflowSchedule,
} from '@/lib/scheduleApi'
import { apiErrorMessage } from '@/services/http/error'
import { ScheduleFormModal } from './ScheduleFormModal'

const SCHEDULE_TYPE_LABELS: Record<string, string> = {
  ONCE: 'Một lần',
  DAILY: 'Hằng ngày',
  WEEKLY: 'Hằng tuần',
}

const WEEKDAY_LABELS: Record<string, string> = {
  '0': 'CN',
  '1': 'T2',
  '2': 'T3',
  '3': 'T4',
  '4': 'T5',
  '5': 'T6',
  '6': 'T7',
}

function formatDateTimeVn(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDaysOfWeek(days?: string | null): string {
  if (!days) return ''
  return days
    .split(',')
    .map((d) => WEEKDAY_LABELS[d.trim()] ?? d.trim())
    .join(', ')
}

function statusBadgeStyle(status?: string | null): string {
  switch ((status ?? '').toLowerCase()) {
    case 'dispatched':
      return 'bg-[#e8f5ed] text-[#237a45]'
    case 'queued':
      return 'bg-[#e8f1ff] text-[#1d4ed8]'
    case 'skipped':
      return 'bg-[#fff4df] text-[#946200]'
    case 'failed':
      return 'bg-[#fff0f1] text-[#b42318]'
    default:
      return 'bg-[#f0eff2] text-[#626776]'
  }
}

export default function ScheduleList() {
  const [schedules, setSchedules] = useState<WorkflowSchedule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<WorkflowSchedule | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadSchedules = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const items = await getSchedulesFromApi()
      setSchedules(Array.isArray(items) ? items : [])
    } catch (err) {
      setError(apiErrorMessage(err, 'Không thể tải danh sách lịch chạy quy trình.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSchedules()
  }, [loadSchedules])

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return schedules.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false
      if (statusFilter === 'paused' && item.isActive) return false
      if (!keyword) return true
      return (
        item.name.toLowerCase().includes(keyword) ||
        (item.workflowName ?? '').toLowerCase().includes(keyword) ||
        (item.robotName ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [schedules, search, statusFilter])

  const handleToggle = async (item: WorkflowSchedule) => {
    setBusyId(item.id)
    setError(null)
    setNotice(null)
    try {
      await toggleScheduleInApi(item.id, !item.isActive)
      await loadSchedules()
    } catch (err) {
      setError(apiErrorMessage(err, 'Không thể thay đổi trạng thái lịch.'))
    } finally {
      setBusyId(null)
    }
  }

  const handleRunNow = async (item: WorkflowSchedule) => {
    setBusyId(item.id)
    setError(null)
    setNotice(null)
    try {
      const res = await runScheduleNowInApi(item.id)
      setNotice(`Đã kích hoạt "${item.name}" (${res.status}).`)
      await loadSchedules()
    } catch (err) {
      setError(apiErrorMessage(err, 'Không thể chạy ngay lịch này.'))
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (item: WorkflowSchedule) => {
    if (!window.confirm(`Xóa lịch "${item.name}"?`)) return
    setBusyId(item.id)
    setError(null)
    setNotice(null)
    try {
      await deleteScheduleInApi(item.id)
      await loadSchedules()
    } catch (err) {
      setError(apiErrorMessage(err, 'Không thể xóa lịch.'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="min-h-full bg-[#f8f9fc] p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef2ff] text-[#4b6bfb]">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[#1f2430]">Lịch chạy quy trình</h1>
              <p className="text-sm text-[#687082]">
                Tự động chạy workflow trên robot đúng ngày giờ đã hẹn.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditing(null)
              setModalOpen(true)
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#4b6bfb] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#3c5be8]"
          >
            <Plus className="h-4 w-4" />
            Tạo lịch mới
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-[#f5c2c7] bg-[#fff2f4] px-4 py-3 text-sm text-[#b42318]">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-[#bce3cb] bg-[#eefaf2] px-4 py-3 text-sm text-[#1e6a3c]">
            {notice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e3e5ec] bg-white p-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b93a5]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên lịch, workflow, robot..."
              className="w-full rounded-xl border border-[#dcdfe8] py-2 pl-9 pr-3 text-sm text-[#1f2430] focus:border-[#4b6bfb] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            {(['all', 'active', 'paused'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  statusFilter === tab
                    ? 'bg-[#1f2430] text-white'
                    : 'border border-[#dcdfe8] bg-white text-[#5a6274] hover:bg-[#f4f5f8]'
                }`}
              >
                {tab === 'all' ? 'Tất cả' : tab === 'active' ? 'Đang bật' : 'Đang tắt'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#e3e5ec] bg-white">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#687082]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tải danh sách lịch...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#687082]">
              Chưa có lịch chạy quy trình nào phù hợp.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-[#eceef4] bg-[#f9fafc] text-xs font-semibold uppercase tracking-wide text-[#687082]">
                  <tr>
                    <th className="px-4 py-3">Tên lịch</th>
                    <th className="px-4 py-3">Quy trình</th>
                    <th className="px-4 py-3">Robot & Bản đồ</th>
                    <th className="px-4 py-3">Lịch trình</th>
                    <th className="px-4 py-3">Lần chạy tiếp theo</th>
                    <th className="px-4 py-3">Lần chạy gần nhất</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eceef4]">
                  {filtered.map((item) => {
                    const isBusy = busyId === item.id
                    return (
                      <tr key={item.id} className="hover:bg-[#fafbfe]">
                        <td className="px-4 py-3 font-medium text-[#1f2430]">{item.name}</td>
                        <td className="px-4 py-3 text-[#4b5263]">
                          <div>{item.workflowName ?? '—'}</div>
                          <div className="text-xs text-[#8b93a5]">{item.workflowCode ?? item.workflowType ?? ''}</div>
                        </td>
                        <td className="px-4 py-3 text-[#4b5263]">
                          <div>{item.robotName ?? '—'}</div>
                          <div className="text-xs text-[#8b93a5]">{item.mapName ?? '—'}</div>
                        </td>
                        <td className="px-4 py-3 text-[#4b5263]">
                          <div className="font-medium">
                            {SCHEDULE_TYPE_LABELS[item.scheduleType] ?? item.scheduleType} · {item.scheduleTime.slice(0, 5)}
                          </div>
                          <div className="text-xs text-[#8b93a5]">
                            {item.startDate}
                            {item.endDate ? ` → ${item.endDate}` : ''}
                            {item.scheduleType === 'WEEKLY' && item.daysOfWeek
                              ? ` (${formatDaysOfWeek(item.daysOfWeek)})`
                              : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#4b5263]">
                          {formatDateTimeVn(item.nextRunAtUtc)}
                        </td>
                        <td className="px-4 py-3">
                          {item.lastRunStatus ? (
                            <div className="space-y-1">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeStyle(
                                  item.lastRunStatus,
                                )}`}
                              >
                                {item.lastRunStatus}
                              </span>
                              <div className="text-xs text-[#8b93a5]">{formatDateTimeVn(item.lastRunAtUtc)}</div>
                              {item.lastRunError && (
                                <div className="max-w-[220px] truncate text-xs text-[#b42318]" title={item.lastRunError}>
                                  {item.lastRunError}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-[#8b93a5]">Chưa chạy</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              item.isActive
                                ? 'bg-[#e8f5ed] text-[#237a45]'
                                : 'bg-[#f0eff2] text-[#626776]'
                            }`}
                          >
                            {item.isActive ? 'Đang bật' : 'Đã tắt'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRunNow(item)}
                              title="Chạy ngay"
                              className="rounded-lg border border-[#dcdfe8] p-1.5 text-[#3c5be8] hover:bg-[#eef2ff] disabled:opacity-50"
                            >
                              <Play className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggle(item)}
                              title={item.isActive ? 'Tắt lịch' : 'Bật lịch'}
                              className="rounded-lg border border-[#dcdfe8] p-1.5 text-[#4b5263] hover:bg-[#f4f5f8] disabled:opacity-50"
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditing(item)
                                setModalOpen(true)
                              }}
                              title="Chỉnh sửa"
                              className="rounded-lg border border-[#dcdfe8] p-1.5 text-[#4b5263] hover:bg-[#f4f5f8] disabled:opacity-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(item)}
                              title="Xóa"
                              className="rounded-lg border border-[#dcdfe8] p-1.5 text-[#b42318] hover:bg-[#fff0f1] disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ScheduleFormModal
        open={modalOpen}
        editing={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => void loadSchedules()}
      />
    </div>
  )
}

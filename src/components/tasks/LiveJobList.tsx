import { useEffect, useState } from 'react'
import { Eye, Radio } from 'lucide-react'
import { useNavigate } from 'react-router'
import { apiGet, type BackendJobListItem, type BackendJobListResponse } from '@/lib/jobApi'
import { formatProjectDateTime } from '@/lib/dateTime'

const pageSize = 6

const statusLabels: Record<string, string> = {
  QUEUED: 'Đang chờ',
  PENDING: 'Đang chờ',
  RUNNING: 'Đang chạy',
  ACCEPTED: 'Đã tiếp nhận',
  CANCEL_REQUESTED: 'Đang yêu cầu hủy',
  COMPLETED: 'Đã hoàn thành',
  SUCCEEDED: 'Đã hoàn thành',
  FAILED: 'Thất bại',
  ERROR: 'Thất bại',
  CANCELLED: 'Đã hủy',
  CANCELED: 'Đã hủy',
}

const statusStyles: Record<string, string> = {
  QUEUED: 'bg-[#fff4df] text-[#946200]',
  PENDING: 'bg-[#fff4df] text-[#946200]',
  RUNNING: 'bg-[#eaf1fb] text-[#315f9e]',
  ACCEPTED: 'bg-[#eaf1fb] text-[#315f9e]',
  CANCEL_REQUESTED: 'bg-[#eaf1fb] text-[#315f9e]',
  COMPLETED: 'bg-[#e8f5ed] text-[#237a45]',
  SUCCEEDED: 'bg-[#e8f5ed] text-[#237a45]',
  FAILED: 'bg-[#fff0ee] text-[#b42318]',
  ERROR: 'bg-[#fff0ee] text-[#b42318]',
  CANCELLED: 'bg-[#f0eff2] text-[#626776]',
  CANCELED: 'bg-[#f0eff2] text-[#626776]',
}

const priorityLabels: Record<string, string> = {
  LOW: 'Thấp',
  MEDIUM: 'Bình thường',
  NORMAL: 'Bình thường',
  HIGH: 'Cao',
  CRITICAL: 'Khẩn cấp',
}

const priorityStyles: Record<string, string> = {
  LOW: 'bg-[#f0eff2] text-[#626776]',
  MEDIUM: 'bg-[#eaf1fb] text-[#315f9e]',
  NORMAL: 'bg-[#eaf1fb] text-[#315f9e]',
  HIGH: 'bg-[#fff4df] text-[#946200]',
  CRITICAL: 'bg-[#fff0ee] text-[#b42318]',
}

function formatCreatedAt(createdAt: string) {
  return formatProjectDateTime(createdAt, { dateStyle: 'short', timeStyle: 'short' })
}

function LiveJobList() {
  const navigate = useNavigate()
  const [jobs, setJobs] = useState<BackendJobListItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [reachable, setReachable] = useState(true)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)

  const pageCount = Math.max(1, totalPages)
  const firstVisiblePage = Math.max(1, Math.min(currentPage - 2, pageCount - 4))
  const pageNumbers = Array.from({ length: Math.min(pageCount, 5) }, (_, index) => firstVisiblePage + index)

  useEffect(() => {
    let active = true
    let nextPoll: number | undefined
    const refresh = async () => {
      try {
        const query = new URLSearchParams({
          page: String(currentPage),
          pageSize: String(pageSize),
          sortBy: 'createdAt',
          sortOrder: 'desc',
        })
        const result = await apiGet<BackendJobListResponse>(`/api/jobs?${query}`)
        if (active) {
          setReachable(true)
          setRequestError(null)
          const lastPage = Math.max(1, result.totalPages)
          if (currentPage > lastPage) {
            setCurrentPage(lastPage)
          } else {
            setJobs([...result.items].sort((first, second) => {
              const firstCreatedAt = Date.parse(first.createdAt) || 0
              const secondCreatedAt = Date.parse(second.createdAt) || 0
              return secondCreatedAt - firstCreatedAt || second.id.localeCompare(first.id)
            }))
            setTotalCount(result.totalCount)
            setTotalPages(result.totalPages)
          }
        }
      } catch (error) {
        if (active) {
          setReachable(false)
          setRequestError(
            error instanceof Error && error.message === 'Backend returned HTTP 401'
              ? 'Backend từ chối yêu cầu (401). Hãy đăng nhập bằng tài khoản có quyền xem nhiệm vụ.'
              : null,
          )
        }
      }
      if (active) nextPoll = window.setTimeout(refresh, 5000)
    }
    void refresh()
    return () => {
      active = false
      if (nextPoll !== undefined) window.clearTimeout(nextPoll)
    }
  }, [currentPage])

  return (
    <section className="border border-[#d9dce5] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e9ebef] px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center bg-emerald-50 text-emerald-700"><Radio className="h-4 w-4" /></span>
          <div>
            <h2 className="text-base font-semibold text-[#17181c]">Nhiệm vụ của robot</h2>
            <p className="mt-0.5 text-sm text-[#596174]">Nhấp vào hàng hoặc biểu tượng mắt để xem chi tiết nhiệm vụ.</p>
          </div>
        </div>
        <span className={`text-xs font-medium ${reachable ? 'text-emerald-700' : 'text-amber-700'}`}>
          {reachable ? 'Trực tiếp · tự động làm mới' : requestError ?? 'Không thể kết nối backend'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr>
              <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-[#687386]">Tên</th>
              <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-[#687386]">Mức độ ưu tiên</th>
              <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-[#687386]">Trạng thái</th>
              <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-[#687386]">Ngày tạo</th>
              <th className="w-20 px-5 py-3 text-center text-xs font-semibold uppercase tracking-wide text-[#687386]">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#edf0f3]">
            {jobs.length ? jobs.map((job) => {
              const status = job.status?.toUpperCase() ?? ''
              const priority = job.priority?.toUpperCase() ?? ''

              return (
                <tr
                  key={job.id}
                  aria-label={`Xem chi tiết nhiệm vụ ${job.workflowName}`}
                  tabIndex={0}
                  onClick={() => navigate(`/tasks/${job.id}`)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      navigate(`/tasks/${job.id}`)
                    }
                  }}
                  className="cursor-pointer outline-none transition-colors hover:bg-[#f8f9fb] focus-visible:bg-[#f8f9fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
                >
                  <td className="px-5 py-4 text-sm font-medium text-[#17181c]">{job.workflowName}</td>
                  <td className="px-5 py-4">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${priorityStyles[priority] ?? 'bg-[#eef1f5] text-[#596174]'}`}>
                      {priorityLabels[priority] ?? job.priority}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[status] ?? 'bg-[#eef1f5] text-[#596174]'}`}>
                      {statusLabels[status] ?? job.status ?? 'Không rõ'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm text-[#596174]">{formatCreatedAt(job.createdAt)}</td>
                  <td className="px-5 py-4 text-center">
                    <button
                      type="button"
                      aria-label={`Xem chi tiết nhiệm vụ ${job.workflowName}`}
                      title="Xem chi tiết"
                      onClick={(event) => {
                        event.stopPropagation()
                        navigate(`/tasks/${job.id}`)
                      }}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#596174] transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              )
            }) : (
              <tr>
                <td colSpan={5} className="px-5 py-5 text-sm text-[#596174]">
                  {reachable ? 'Chưa có nhiệm vụ nào được ghi nhận.' : requestError ?? 'Hãy đặt VITE_API_BASE_URL trỏ đến backend LiBot để xem nhiệm vụ trực tiếp.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totalCount > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e9ebef] px-4 py-3 sm:px-5">
          <p className="text-xs text-[#77808e]" aria-live="polite">
            Hiển thị {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, totalCount)} / {totalCount} nhiệm vụ
          </p>
          <nav className="flex items-center gap-1" aria-label="Phân trang nhiệm vụ">
            <button
              type="button"
              onClick={() => setCurrentPage(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Trang trước"
              className="flex h-8 w-8 items-center justify-center text-[#596174] hover:bg-[#f1eff5] disabled:cursor-not-allowed disabled:opacity-40"
            >
              ‹
            </button>
            {pageNumbers.map((page) => (
              <button
                key={page}
                type="button"
                onClick={() => setCurrentPage(page)}
                aria-label={`Trang ${page}`}
                aria-current={page === currentPage ? 'page' : undefined}
                className={page === currentPage
                  ? 'flex h-8 min-w-8 items-center justify-center bg-primary px-2 text-xs font-medium text-white'
                  : 'flex h-8 min-w-8 items-center justify-center px-2 text-xs font-medium text-[#596174] hover:bg-[#f1eff5]'}
              >
                {page}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCurrentPage(currentPage + 1)}
              disabled={currentPage === pageCount}
              aria-label="Trang sau"
              className="flex h-8 w-8 items-center justify-center text-[#596174] hover:bg-[#f1eff5] disabled:cursor-not-allowed disabled:opacity-40"
            >
              ›
            </button>
          </nav>
        </div>
      )}
    </section>
  )
}

export default LiveJobList

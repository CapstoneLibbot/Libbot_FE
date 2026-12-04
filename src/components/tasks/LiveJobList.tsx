import { useEffect, useState } from 'react'
import { ArrowUpRight, Radio } from 'lucide-react'
import { Link } from 'react-router'
import { apiGet, type BackendJobListItem, type BackendJobListResponse } from '@/lib/jobApi'

const pageSize = 6

function LiveJobList() {
  const [jobs, setJobs] = useState<BackendJobListItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [reachable, setReachable] = useState(true)
  const [currentPage, setCurrentPage] = useState(1)

  const pageCount = Math.max(1, totalPages)
  const firstVisiblePage = Math.max(1, Math.min(currentPage - 2, pageCount - 4))
  const pageNumbers = Array.from({ length: Math.min(pageCount, 5) }, (_, index) => firstVisiblePage + index)

  useEffect(() => {
    let active = true
    let nextPoll: number | undefined
    const refresh = async () => {
      try {
        const result = await apiGet<BackendJobListResponse>(`/api/jobs?page=${currentPage}&pageSize=${pageSize}`)
        if (active) {
          setReachable(true)
          const lastPage = Math.max(1, result.totalPages)
          if (currentPage > lastPage) {
            setCurrentPage(lastPage)
          } else {
            setJobs(result.items)
            setTotalCount(result.totalCount)
            setTotalPages(result.totalPages)
          }
        }
      } catch {
        if (active) setReachable(false)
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e9ebef] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center bg-emerald-50 text-emerald-700"><Radio className="h-4 w-4" /></span>
          <div>
            <h2 className="text-sm font-semibold text-[#252933]">Nhiệm vụ của robot</h2>
            <p className="mt-0.5 text-[11px] text-[#77808e]">Mở nhiệm vụ để khởi chạy khi sẵn sàng và theo dõi tiến độ trực tiếp.</p>
          </div>
        </div>
        <span className={`text-[11px] font-medium ${reachable ? 'text-emerald-700' : 'text-amber-700'}`}>
          {reachable ? 'Trực tiếp · tự động làm mới' : 'Không thể kết nối backend'}
        </span>
      </div>

      {jobs.length ? (
        <div className="divide-y divide-[#edf0f3]">
          {jobs.map((job) => (
            <Link key={job.id} to={`/tasks/${job.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-[#f8f9fb] sm:px-5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#252933]">{job.workflowName}</p>
                <p className="mt-1 truncate font-mono text-[10px] text-[#89909d]">{job.id} · {job.runtimeId ?? 'môi trường robot'}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-[#eef1f5] px-2.5 py-1 text-[10px] font-semibold text-[#596174]">{job.status}</span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">Theo dõi <ArrowUpRight className="h-3.5 w-3.5" /></span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="px-5 py-4 text-xs text-[#77808e]">{reachable ? 'Chưa có nhiệm vụ nào được ghi nhận.' : 'Hãy đặt VITE_API_BASE_URL trỏ đến backend LiBot để xem nhiệm vụ trực tiếp.'}</p>
      )}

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

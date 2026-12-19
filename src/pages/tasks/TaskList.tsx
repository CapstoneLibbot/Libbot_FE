import { useState } from 'react'
import { CheckSquare, Plus, RotateCcw } from 'lucide-react'
import { useNavigate } from 'react-router'
import LiveJobList from '@/components/tasks/LiveJobList'
import { resetStuckJobs } from '@/features/operations/api'

function TaskList() {
  const navigate = useNavigate()
  const [isResetting, setIsResetting] = useState(false)
  const [listKey, setListKey] = useState(0)
  const [resetNotice, setResetNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const handleReset = async () => {
    if (isResetting) return
    const confirmed = window.confirm(
      'Hủy toàn bộ nhiệm vụ đang Running/Pending, nhả khóa runtime và gửi lệnh dừng robot?',
    )
    if (!confirmed) return
    setIsResetting(true)
    setResetNotice(null)
    try {
      const result = await resetStuckJobs()
      setListKey((current) => current + 1)
      setResetNotice({
        type: 'success',
        text: `Đã làm sạch ${result.cancelledCount} nhiệm vụ đang chờ/chạy và reset khóa điều khiển robot.`,
      })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Không thể reset trạng thái nhiệm vụ.'
      setResetNotice({ type: 'error', text: message })
    } finally {
      setIsResetting(false)
    }
  }

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 font-sans text-[#17181c] sm:p-8">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10">
              <CheckSquare className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#17181c]">Nhiệm vụ</h1>
              <p className="mt-0.5 text-sm text-[#596174]">Chọn nhiệm vụ để xem tiến độ và thông tin chi tiết.</p>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleReset()}
              disabled={isResetting}
              className="inline-flex h-10 items-center gap-2 border border-amber-300 bg-amber-50 px-3.5 text-sm font-semibold text-amber-800 shadow-sm transition-colors hover:bg-amber-100 disabled:opacity-60"
            >
              <RotateCcw className={`h-4 w-4 ${isResetting ? 'animate-spin' : ''}`} />
              {isResetting ? 'Đang làm sạch...' : 'Reset trạng thái'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/tasks/create')}
              className="inline-flex h-10 items-center gap-2 bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Plus className="h-4 w-4" />
              Tạo nhiệm vụ
            </button>
          </div>
        </div>

        {resetNotice ? (
          <div
            className={`rounded-md border px-4 py-3 text-sm ${
              resetNotice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {resetNotice.text}
          </div>
        ) : null}

        <LiveJobList key={listKey} />
      </div>
    </div>
  )
}

export default TaskList

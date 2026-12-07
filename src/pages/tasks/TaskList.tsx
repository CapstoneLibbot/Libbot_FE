import { CheckSquare, Plus } from 'lucide-react'
import { useNavigate } from 'react-router'
import LiveJobList from '@/components/tasks/LiveJobList'

function TaskList() {
  const navigate = useNavigate()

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
          <button
            type="button"
            onClick={() => navigate('/tasks/create')}
            className="ml-auto inline-flex h-10 items-center gap-2 bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Plus className="h-4 w-4" />
            Tạo nhiệm vụ
          </button>
        </div>

        <LiveJobList />
      </div>
    </div>
  )
}

export default TaskList

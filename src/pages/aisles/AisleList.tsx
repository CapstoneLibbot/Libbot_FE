import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  AlertCircle,
  ChevronDown,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Route,
  Search,
  X,
} from 'lucide-react'

import { aisleApi } from '@/features/aisles/api/aisleApi'
import type { AisleRecord } from '@/features/aisles/types/aisle'
import InfrastructureStatusBadge from '@/components/common/InfrastructureStatusBadge'
import { floorApi } from '@/features/floors/api/floorApi'
import type { FloorOptionRecord } from '@/features/floors/types/floor'
import { getErrorMessage } from '@/services/http/error'
import { AisleFormDialog, type AisleFormData } from './AisleDetail'

export default function AisleList() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ALL')
  const [floorId, setFloorId] = useState('ALL')
  const [createOpen, setCreateOpen] = useState(false)

  const [aisles, setAisles] = useState<AisleRecord[]>([])
  const [floors, setFloors] = useState<FloorOptionRecord[]>([])
  const [isFloorOptionsLoading, setIsFloorOptionsLoading] = useState(true)
  const [floorOptionsError, setFloorOptionsError] = useState<string | null>(null)
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [totalPages, setTotalPages] = useState(1)

  const [isLoading, setIsLoading] = useState(true)
  const [errorNotice, setErrorNotice] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  const loadFloorOptions = async () => {
    setIsFloorOptionsLoading(true)
    setFloorOptionsError(null)
    try {
      const data = await floorApi.getFloors({
        page: 1,
        pageSize: 20,
        sortBy: 'floorNumber',
        sortOrder: 'asc',
      })
      setFloors(data.items)
    } catch (err) {
      setFloorOptionsError(getErrorMessage(err))
    } finally {
      setIsFloorOptionsLoading(false)
    }
  }

  useEffect(() => {
    void loadFloorOptions()
  }, [])

  const loadAisles = async () => {
    setIsLoading(true)
    setErrorNotice(null)
    try {
      const data = await aisleApi.getAisles({
        page,
        pageSize,
        searchTerm: search.trim() || undefined,
        floorId: floorId === 'ALL' ? undefined : floorId,
        status: status === 'ALL' ? undefined : status,
        sortBy: 'name',
        sortOrder: 'asc',
        expand: 'floor,shelves',
      })
      setAisles(data.items)
      setTotalCount(data.totalCount)
      setTotalPages(data.totalPages)
    } catch (err) {
      setErrorNotice(getErrorMessage(err))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadAisles()
  }, [page, status, floorId])

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setPage(1)
    void loadAisles()
  }

  const clearFilters = () => {
    setSearch('')
    setStatus('ALL')
    setFloorId('ALL')
    setPage(1)
  }

  const handleCreate = async (formData: AisleFormData) => {
    try {
      setActionNotice(null)
      await aisleApi.createAisle({ ...formData, status: 'ACTIVE' })
      setCreateOpen(false)
      setActionNotice('Đã tạo dãy sách thành công.')
      setPage(1)
      void loadAisles()
    } catch (err) {
      alert(getErrorMessage(err))
    }
  }

  const hasFilters = search !== '' || status !== 'ALL' || floorId !== 'ALL'

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 text-[#17181c] sm:p-8">
      <div className="space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10">
              <Route className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Dãy sách</h1>
              <p className="mt-0.5 text-sm text-[#596174]">
                Quản lý các dãy sách trong thư viện và vị trí trên từng lầu.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="flex h-10 items-center gap-2 bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Thêm dãy sách
          </button>
        </header>

        {actionNotice && (
          <div className="flex items-center justify-between rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-4 py-3 text-sm text-[#166534]">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-[#166534] hover:opacity-75"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {errorNotice && (
          <div className="flex items-center gap-2 rounded-md border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-sm text-[#991b1b]">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{errorNotice}</span>
            <button
              type="button"
              onClick={() => void loadAisles()}
              className="ml-auto flex items-center gap-1 font-semibold underline hover:no-underline"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Thử lại
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleSearchSubmit} className="relative w-full max-w-[320px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#687386]" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm theo tên dãy sách..."
              className="h-10 w-full border border-[#d7d9e2] bg-white pl-9 pr-3 text-sm outline-none placeholder:text-[#7b8190] focus:border-primary"
            />
          </form>

          <SelectFilter
            value={floorId}
            onChange={(value) => {
              setFloorId(value)
              setPage(1)
            }}
            ariaLabel="Lọc theo lầu"
          >
            <option value="ALL">Tất cả các lầu</option>
            {floors.map((floor) => (
              <option key={floor.id} value={floor.id}>
                Lầu {floor.floorNumber}
              </option>
            ))}
          </SelectFilter>

          <SelectFilter
            value={status}
            onChange={(value) => {
              setStatus(value)
              setPage(1)
            }}
            ariaLabel="Lọc theo trạng thái"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="MAINTENANCE">Đang bảo trì</option>
            <option value="INACTIVE">Ngừng hoạt động</option>
          </SelectFilter>

          <button
            type="button"
            onClick={clearFilters}
            disabled={!hasFilters}
            className="flex h-10 items-center gap-2 border border-[#d7d9e2] bg-white px-4 text-sm font-medium text-[#3f4654] hover:bg-[#f1eff5] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            Xóa bộ lọc
          </button>
        </div>

        <div className="flex items-center justify-between text-xs text-[#687386]">
          <p>
            Hiển thị {aisles.length}/{totalCount} dãy sách
          </p>
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="border border-[#d7d9e2] bg-white px-2.5 py-1 disabled:opacity-40"
              >
                Trước
              </button>
              <span>
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                className="border border-[#d7d9e2] bg-white px-2.5 py-1 disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          )}
        </div>

        <div className="overflow-hidden border border-[#d9dce5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#d9dce5] bg-[#f5f4f8]">
                  <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-[#3f4654]">
                    Tên dãy sách
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-[#3f4654]">
                    Lầu
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-[#3f4654]">
                    Số kệ
                  </th>
                  <th className="w-[180px] whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-[#3f4654]">
                    Trạng thái
                  </th>
                  <th className="w-[90px] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wide text-[#3f4654]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-14 text-center">
                      <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
                      <p className="mt-3 font-medium text-[#3f4654]">Đang tải danh sách dãy sách...</p>
                    </td>
                  </tr>
                ) : aisles.length > 0 ? (
                  aisles.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => navigate(`/aisles/${item.id}`)}
                      role="link"
                      tabIndex={0}
                      aria-label={`Mở ${item.name}`}
                      className="cursor-pointer border-b border-[#d9dce5] last:border-b-0 hover:bg-[#faf9fc]"
                    >
                      <td className="px-4 py-4 font-medium text-primary hover:underline">
                        {item.name}
                      </td>
                      <td className="px-4 py-4 text-[#596174]">
                        {item.floor ? (
                          <Link
                            to={`/floors/${item.floor.id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="text-[#17181c] hover:text-primary hover:underline"
                          >
                            Lầu {item.floor.floorNumber}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-4 text-[#596174]">
                        {item.shelves ? `${item.shelves.length} kệ` : '—'}
                      </td>
                      <td className="px-4 py-4">
                        <InfrastructureStatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            navigate(`/aisles/${item.id}`)
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center text-[#596174] hover:bg-[#eff5ff] hover:text-primary"
                          title={`Xem chi tiết ${item.name}`}
                          aria-label={`Xem chi tiết ${item.name}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <EmptyTable
                    colSpan={5}
                    title="Không tìm thấy dãy sách"
                    description="Hãy thử thay đổi bộ lọc hoặc từ khóa tìm kiếm."
                  />
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {createOpen && (
        <AisleFormDialog
          title="Thêm dãy sách"
          floors={floors}
          floorOptionsLoading={isFloorOptionsLoading}
          floorOptionsError={floorOptionsError}
          onRetryFloorOptions={loadFloorOptions}
          onClose={() => setCreateOpen(false)}
          onSubmit={handleCreate}
        />
      )}
    </div>
  )
}

function SelectFilter({
  value,
  onChange,
  ariaLabel,
  children,
}: {
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  children: ReactNode
}) {
  return (
    <div className="relative w-44">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
        className="h-10 w-full appearance-none border border-[#d7d9e2] bg-white px-3 pr-9 text-sm outline-none focus:border-primary"
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#687386]" />
    </div>
  )
}

function EmptyTable({
  colSpan,
  title,
  description,
}: {
  colSpan: number
  title: string
  description: string
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-6 py-14 text-center">
        <Route className="mx-auto h-8 w-8 text-[#89909f]" />
        <p className="mt-3 font-medium text-[#3f4654]">{title}</p>
        <p className="mt-1 text-sm text-[#7b8190]">{description}</p>
      </td>
    </tr>
  )
}

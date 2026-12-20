import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { operationsApi, type DispatchBookOption } from '../operationsApi'

interface DispatchBookPickerProps {
  mapId: string
  selectedBookId: string
  onSelectBook: (bookId: string) => void
}

const PAGE_SIZE = 15

export function DispatchBookPicker({
  mapId,
  selectedBookId,
  onSelectBook,
}: DispatchBookPickerProps) {
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [items, setItems] = useState<DispatchBookOption[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const requestSeqRef = useRef(0)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (!mapId) {
        setItems([])
        setHasMore(false)
        return
      }
      const seq = ++requestSeqRef.current
      if (append) {
        setLoadingMore(true)
      } else {
        setLoading(true)
      }
      setError('')
      try {
        const res = await operationsApi.listDispatchBooks(
          mapId,
          debouncedSearch,
          targetPage,
          PAGE_SIZE,
        )
        if (seq !== requestSeqRef.current) return
        setItems((prev) => (append ? [...prev, ...res.items] : res.items))
        setPage(res.page)
        setHasMore(res.hasMore)

        if (!append) {
          const stillValid = res.items.some(
            (item) => item.id === selectedBookId && item.isReadyOnMap,
          )
          if (!stillValid) {
            const firstReady = res.items.find((item) => item.isReadyOnMap)
            onSelectBook(firstReady?.id ?? '')
          }
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách sách.')
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [mapId, debouncedSearch, selectedBookId, onSelectBook],
  )

  useEffect(() => {
    void loadPage(1, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapId, debouncedSearch])

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (loading || loadingMore || !hasMore) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) {
      void loadPage(page + 1, true)
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-2.5 text-xs">
      <p className="font-medium text-slate-700">Chọn sách cần hướng dẫn:</p>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Tìm theo tên sách..."
          className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div
        onScroll={handleScroll}
        className="max-h-48 space-y-1 overflow-y-auto pr-0.5"
      >
        {loading ? (
          <div className="flex items-center justify-center gap-1.5 py-4 text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Đang tải danh sách sách...</span>
          </div>
        ) : error ? (
          <p className="py-2 text-rose-600">{error}</p>
        ) : items.length === 0 ? (
          <p className="py-3 text-center text-slate-400">
            Không có sách khả dụng phù hợp.
          </p>
        ) : (
          items.map((book) => {
            const disabled = !book.isReadyOnMap
            const checked = selectedBookId === book.id
            return (
              <label
                key={book.id}
                className={`flex items-start justify-between gap-2 rounded-lg border px-2 py-1.5 transition-colors ${
                  disabled
                    ? 'cursor-not-allowed border-slate-100 bg-slate-50/70 text-slate-400'
                    : checked
                      ? 'cursor-pointer border-blue-200 bg-blue-50/60 text-slate-800'
                      : 'cursor-pointer border-transparent hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="dispatch-book-pick"
                    disabled={disabled}
                    checked={checked}
                    onChange={() => onSelectBook(book.id)}
                    className="mt-0.5"
                  />
                  <span className="leading-snug">
                    <span className="block font-medium">{book.title}</span>
                    <span className="block text-[10px] text-slate-500">
                      {book.isReadyOnMap
                        ? `Kệ ${book.shelfName ?? '—'} • Còn ${book.mappedAvailableCount} bản`
                        : `${book.shelfName ? `Kệ ${book.shelfName} • ` : ''}Còn ${book.availableCount} bản`}
                    </span>
                  </span>
                </span>
                {!book.isReadyOnMap && (
                  <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                    {book.unavailableReason ?? 'Kệ chưa gắn bản đồ'}
                  </span>
                )}
              </label>
            )
          })
        )}

        {loadingMore && (
          <div className="flex items-center justify-center gap-1.5 py-2 text-[11px] text-slate-400">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Đang tải thêm...</span>
          </div>
        )}
      </div>
    </div>
  )
}

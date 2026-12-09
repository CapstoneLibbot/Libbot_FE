import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, MapPin, Search, X } from 'lucide-react'
import type { EndpointRecord } from '@/lib/shelfApi'

type EndpointComboboxProps = {
  endpoints: EndpointRecord[]
  selectedEndpointId?: string | null
  placeholder?: string
  onSelect: (endpoint: EndpointRecord) => void
  onClear?: () => void
}

export function EndpointCombobox({
  endpoints,
  selectedEndpointId,
  placeholder = 'Tìm Endpoint (tên, loại...)',
  onSelect,
  onClear,
}: EndpointComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlightIndex, setHighlightIndex] = useState(0)

  const selectedEndpoint = useMemo(
    () => endpoints.find((ep) => ep.id === selectedEndpointId) ?? null,
    [endpoints, selectedEndpointId],
  )

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return endpoints
    return endpoints.filter(
      (ep) =>
        ep.name.toLowerCase().includes(term) ||
        ep.endpointType.toLowerCase().includes(term),
    )
  }, [endpoints, query])

  useEffect(() => {
    setHighlightIndex(0)
  }, [query, open])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const displayValue = open ? query : selectedEndpoint ? selectedEndpoint.name : query

  const handleSelect = (ep: EndpointRecord) => {
    onSelect(ep)
    setQuery('')
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#858b98]" />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label="Tìm và chọn Endpoint"
          value={displayValue}
          placeholder={selectedEndpoint ? selectedEndpoint.name : placeholder}
          onFocus={() => {
            setQuery('')
            setOpen(true)
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            if (!open) setOpen(true)
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setOpen(true)
              return
            }
            if (!open) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setHighlightIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHighlightIndex((i) => Math.max(i - 1, 0))
            } else if (e.key === 'Enter' && filtered[highlightIndex]) {
              e.preventDefault()
              handleSelect(filtered[highlightIndex])
            } else if (e.key === 'Escape') {
              setOpen(false)
            }
          }}
          className="h-9 w-full rounded-md border border-[#d7d9e2] bg-white pl-8 pr-14 text-xs text-[#17181c] outline-none transition placeholder:text-[#858b98] focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
        <div className="absolute right-2 flex items-center gap-1">
          {(selectedEndpoint || query) && onClear && (
            <button
              type="button"
              aria-label="Xóa lựa chọn"
              onClick={() => {
                setQuery('')
                onClear()
              }}
              className="rounded p-0.5 text-[#858b98] hover:bg-[#f1f5f9] hover:text-[#334155]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Mở danh sách Endpoint"
            onClick={() => setOpen((prev) => !prev)}
            className="rounded p-0.5 text-[#64748b] hover:bg-[#f1f5f9]"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-[#d7d9e2] bg-white py-1 shadow-lg">
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-center text-xs text-[#64748b]">
              Không tìm thấy Endpoint phù hợp.
            </div>
          ) : (
            filtered.map((ep, index) => {
              const isSelected = ep.id === selectedEndpointId
              const isHighlighted = index === highlightIndex
              return (
                <button
                  key={ep.id}
                  type="button"
                  onMouseEnter={() => setHighlightIndex(index)}
                  onClick={() => handleSelect(ep)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                    isHighlighted
                      ? 'bg-primary/10 text-[#17181c]'
                      : isSelected
                        ? 'bg-[#f8fafc] font-semibold text-primary'
                        : 'text-[#334155] hover:bg-[#f8fafc]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <MapPin className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'text-primary' : 'text-[#64748b]'}`} />
                    <span className="truncate font-medium">{ep.name}</span>
                    <span className="shrink-0 rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[10px] font-semibold text-[#475569]">
                      {ep.endpointType}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#64748b]">
                    ({ep.positionX.toFixed(2)}, {ep.positionY.toFixed(2)})
                  </span>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

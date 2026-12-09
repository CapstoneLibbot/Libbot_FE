import { useEffect, useMemo, useState } from 'react'
import { Check, MapPin, X } from 'lucide-react'
import {
  getSavedMapEndpoints,
  getSavedMaps,
  getSavedRobotMapDetails,
  type SavedMapEndpoint,
  type SavedRobotMapDetails,
} from '@/features/maps/api/runtimeApi'
import LiveOccupancyMap from '@/features/maps/components/LiveOccupancyMap'
import type { SavedMap } from '@/features/maps/types/runtime'

export type SelectedMapTarget = {
  x: number
  y: number
  theta: number
  endpointId?: string
  endpointName?: string
}

type MapPointPickerModalProps = {
  open: boolean
  initialTarget: { x: number; y: number; theta: number }
  onClose: () => void
  onConfirm: (target: SelectedMapTarget) => void
}

export function MapPointPickerModal({
  open,
  initialTarget,
  onClose,
  onConfirm,
}: MapPointPickerModalProps) {
  const [maps, setMaps] = useState<SavedMap[]>([])
  const [selectedMapId, setSelectedMapId] = useState<string>('')
  const [mapDetails, setMapDetails] = useState<SavedRobotMapDetails | null>(null)
  const [mapEndpoints, setMapEndpoints] = useState<SavedMapEndpoint[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<SelectedMapTarget>(initialTarget)

  useEffect(() => {
    if (!open) return
    setDraft(initialTarget)
    let active = true
    setLoading(true)
    setError(null)
    void getSavedMaps()
      .then((list) => {
        if (!active) return
        setMaps(list)
        if (list.length > 0 && !selectedMapId) {
          setSelectedMapId(list[0].id)
        }
      })
      .catch(() => {
        if (active) setError('Không tải được danh sách bản đồ.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open])

  useEffect(() => {
    if (!open || !selectedMapId) return
    let active = true
    setLoading(true)
    setError(null)
    void Promise.all([
      getSavedRobotMapDetails(selectedMapId),
      getSavedMapEndpoints(selectedMapId).catch(() => [] as SavedMapEndpoint[]),
    ])
      .then(([details, eps]) => {
        if (!active) return
        setMapDetails(details)
        setMapEndpoints(eps.filter((e) => e.isActive))
      })
      .catch(() => {
        if (active) setError('Không tải được dữ liệu bản đồ đã chọn.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, selectedMapId])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  const selectedEndpoint = useMemo(
    () => mapEndpoints.find((ep) => ep.id === draft.endpointId) ?? null,
    [mapEndpoints, draft.endpointId],
  )

  const displayedEndpoints = useMemo(() => {
    if (draft.endpointId) return mapEndpoints
    return [
      ...mapEndpoints,
      {
        id: '__picked_point__',
        name: 'Điểm đã chọn',
        endpointType: 'WAYPOINT' as const,
        positionX: draft.x,
        positionY: draft.y,
        theta: draft.theta,
        isActive: true,
      },
    ]
  }, [mapEndpoints, draft])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#d9dce5] bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e5ea] px-5 py-3.5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#17181c]">
              <MapPin className="h-4 w-4 text-primary" />
              Chọn điểm đến trên bản đồ
            </h3>
            <p className="mt-0.5 text-xs text-[#64748b]">
              Click vào Endpoint có sẵn hoặc click vị trí bất kỳ trên bản đồ để lấy tọa độ.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {maps.length > 0 && (
              <select
                aria-label="Chọn bản đồ"
                value={selectedMapId}
                onChange={(e) => setSelectedMapId(e.target.value)}
                className="h-8 rounded-md border border-[#d7d9e2] bg-white px-2.5 text-xs font-medium text-[#17181c] outline-none focus:border-primary"
              >
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              aria-label="Đóng"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#17181c]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative flex-1 overflow-auto bg-[#0f172a] p-4">
          {error ? (
            <div className="flex h-80 items-center justify-center text-sm text-[#fca5a5]">{error}</div>
          ) : loading && !mapDetails ? (
            <div className="flex h-80 items-center justify-center text-sm text-[#94a3b8]">
              Đang tải bản đồ...
            </div>
          ) : (
            <div className="mx-auto max-w-3xl">
              <LiveOccupancyMap
                grid={mapDetails?.grid ?? null}
                endpoints={displayedEndpoints}
                showEndpoints
                selectedEndpointId={draft.endpointId ?? '__picked_point__'}
                endpointPlacementMode
                onEndpointSelect={(id) => {
                  const ep = mapEndpoints.find((item) => item.id === id)
                  if (!ep) return
                  setDraft({
                    x: ep.positionX,
                    y: ep.positionY,
                    theta: ep.theta,
                    endpointId: ep.id,
                    endpointName: ep.name,
                  })
                }}
                onEndpointPlace={(placement) => {
                  setDraft({
                    x: Number(placement.positionX.toFixed(2)),
                    y: Number(placement.positionY.toFixed(2)),
                    theta: Number(placement.theta.toFixed(3)),
                  })
                }}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e4e5ea] bg-[#f8fafc] px-5 py-3">
          <div className="text-xs text-[#334155]">
            {selectedEndpoint ? (
              <span>
                Đang chọn Endpoint:{' '}
                <strong className="text-primary">{selectedEndpoint.name}</strong>{' '}
                <span className="font-mono text-[#64748b]">
                  (x: {draft.x.toFixed(2)}, y: {draft.y.toFixed(2)}, θ: {draft.theta.toFixed(2)})
                </span>
              </span>
            ) : (
              <span>
                Tọa độ tự do:{' '}
                <strong className="font-mono text-[#17181c]">
                  x: {draft.x.toFixed(2)}, y: {draft.y.toFixed(2)}, θ: {draft.theta.toFixed(2)}
                </strong>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-md border border-[#d7d9e2] bg-white px-3 text-xs font-medium text-[#334155] hover:bg-[#f1f5f9]"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm(draft)
                onClose()
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary/90"
            >
              <Check className="h-3.5 w-3.5" />
              Xác nhận điểm đến
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

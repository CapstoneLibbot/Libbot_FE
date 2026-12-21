import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, MapPin, X } from 'lucide-react'
import {
  mapAdminApi,
  type MapDetailRecord,
  type MapEndpointRecord,
} from '@/features/maps/api/mapAdminApi'
import { MapVectorOverlay } from '@/features/maps/components/MapVectorOverlay'
import type { FloorMapSummary } from '@/features/robots/types/robotAdmin'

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
  const [maps, setMaps] = useState<FloorMapSummary[]>([])
  const [selectedMapId, setSelectedMapId] = useState<string>('')
  const [mapDetails, setMapDetails] = useState<MapDetailRecord | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [imgSize, setImgSize] = useState<{ width: number; height: number } | null>(null)
  const [mapEndpoints, setMapEndpoints] = useState<MapEndpointRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<SelectedMapTarget>(initialTarget)
  const imgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    if (!open) return
    setDraft(initialTarget)
    let active = true
    setLoading(true)
    setError(null)
    void mapAdminApi
      .listFloors()
      .then(async (floors) => {
        const allMaps = (
          await Promise.all(
            floors.map((f) => mapAdminApi.listFloorMaps(f.id, 'READY').catch(() => [])),
          )
        ).flat()
        if (!active) return
        setMaps(allMaps)
        if (allMaps.length > 0 && !selectedMapId) {
          setSelectedMapId(allMaps[0].id)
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
  }, [open, initialTarget, selectedMapId])

  useEffect(() => {
    if (!open || !selectedMapId) return
    let active = true
    let urlToRevoke: string | null = null
    setLoading(true)
    setError(null)
    void Promise.all([
      mapAdminApi.getMap(selectedMapId),
      mapAdminApi.getEndpoints(selectedMapId).catch(() => [] as MapEndpointRecord[]),
      mapAdminApi.fetchPreviewUrl(selectedMapId).catch(() => null),
    ])
      .then(([details, eps, url]) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url)
          return
        }
        urlToRevoke = url
        setMapDetails(details)
        setMapEndpoints(eps.filter((e) => e.isActive))
        setPreviewUrl(url)
      })
      .catch(() => {
        if (active) setError('Không tải được dữ liệu bản đồ đã chọn.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke)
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

  const resolution = mapDetails?.resolution || 0.05
  const originX = mapDetails?.originX ?? 0
  const originY = mapDetails?.originY ?? 0
  const width = imgSize?.width ?? mapDetails?.width ?? 0
  const height = imgSize?.height ?? mapDetails?.height ?? 0

  const handleImageClick = (e: React.MouseEvent<HTMLImageElement>) => {
    const img = imgRef.current
    if (!img || width <= 0 || height <= 0) return
    const rect = img.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * width
    const py = ((e.clientY - rect.top) / rect.height) * height

    // Snap to nearby endpoint (within 14px) if clicked
    const nearest = mapEndpoints.find((ep) => {
      const epx = (ep.positionX - originX) / resolution
      const epy = height - (ep.positionY - originY) / resolution
      return Math.hypot(epx - px, epy - py) <= 14
    })
    if (nearest) {
      setDraft({
        x: nearest.positionX,
        y: nearest.positionY,
        theta: nearest.theta,
        endpointId: nearest.id,
        endpointName: nearest.name,
      })
      return
    }

    const wx = Number((originX + px * resolution).toFixed(2))
    const wy = Number((originY + (height - py) * resolution).toFixed(2))
    setDraft({ x: wx, y: wy, theta: 0 })
  }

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

        <div className="relative flex flex-1 items-center justify-center overflow-auto bg-[#0f172a] p-4">
          {error ? (
            <div className="flex h-80 items-center justify-center text-sm text-[#fca5a5]">{error}</div>
          ) : loading && !previewUrl ? (
            <div className="flex h-80 items-center justify-center text-sm text-[#94a3b8]">
              Đang tải bản đồ...
            </div>
          ) : previewUrl ? (
            <div className="relative inline-block max-h-[65vh] overflow-hidden rounded-lg border border-slate-700 bg-white">
              <img
                ref={imgRef}
                src={previewUrl}
                alt={mapDetails?.name ?? 'Bản đồ'}
                onLoad={(e) =>
                  setImgSize({
                    width: e.currentTarget.naturalWidth,
                    height: e.currentTarget.naturalHeight,
                  })
                }
                onClick={handleImageClick}
                className="block max-h-[65vh] w-auto cursor-crosshair select-none"
                style={{ imageRendering: 'pixelated' }}
              />
              {width > 0 && height > 0 && (
                <MapVectorOverlay
                  width={width}
                  height={height}
                  resolution={resolution}
                  originX={originX}
                  originY={originY}
                  zones={[]}
                  endpoints={mapEndpoints}
                  onSelectEndpoint={(ep) =>
                    setDraft({
                      x: ep.positionX,
                      y: ep.positionY,
                      theta: ep.theta,
                      endpointId: ep.id,
                      endpointName: ep.name,
                    })
                  }
                  draftPose={
                    !draft.endpointId
                      ? { x: draft.x, y: draft.y, theta: draft.theta, color: '#2563eb' }
                      : null
                  }
                />
              )}
            </div>
          ) : (
            <div className="flex h-80 items-center justify-center text-sm text-[#94a3b8]">
              Bản đồ chưa có ảnh xem trước.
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

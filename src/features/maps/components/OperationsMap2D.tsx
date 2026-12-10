import { useRef, useState, type PointerEvent } from 'react'

import type {
  OccupancyMapMetadata,
  PathPoint2D,
  Pose2D,
} from '../types/runtime'
import { mapToPixel, pixelToMap } from '../utils/coordinates'
import { rotatePointAroundCenter } from '../utils/orientation'

export type MapOverlayEndpoint = {
  id: string
  name: string
  endpointType: string
  positionX: number
  positionY: number
  theta: number
}

export type MapOverlayZone = {
  id: string
  name: string
  zoneType: string
  minX: number
  minY: number
  maxX: number
  maxY: number
}

type Props = {
  map: OccupancyMapMetadata
  robot?: Pose2D
  draft?: Pose2D | null
  path?: PathPoint2D[] | null
  endpoints?: MapOverlayEndpoint[]
  zones?: MapOverlayZone[]
  zoneDraft?: { minX: number; minY: number; maxX: number; maxY: number; zoneType?: string; name?: string } | null
  draftColor?: string
  highlightedEndpointId?: string | null
  highlightedZoneId?: string | null
  showAllLabels?: boolean
  showEndpoints?: boolean
  showZones?: boolean
  zoom?: number
  interactionMode?: 'POSE' | 'POINT' | 'RECT'
  onDraftChange?: (pose: Pose2D) => void
  onPointPick?: (point: { x: number; y: number }) => void
  onRectChange?: (rect: { minX: number; minY: number; maxX: number; maxY: number }) => void
  onEndpointClick?: (ep: MapOverlayEndpoint) => void
  onZoneClick?: (zone: MapOverlayZone) => void
}

export default function OperationsMap2D({
  map,
  robot,
  draft,
  path,
  endpoints,
  zones,
  zoneDraft,
  draftColor,
  highlightedEndpointId,
  highlightedZoneId,
  showAllLabels = false,
  showEndpoints = true,
  showZones = true,
  zoom = 1,
  interactionMode = 'POSE',
  onDraftChange,
  onPointPick,
  onRectChange,
  onEndpointClick,
  onZoneClick,
}: Props) {
  const [hoveredEpId, setHoveredEpId] = useState<string | null>(null)
  const rectStart = useRef<{ x: number; y: number } | null>(null)
  const rectClickCorner1 = useRef<{ x: number; y: number } | null>(null)
  const dragStart = useRef<Omit<Pose2D, 'yaw'> | null>(null)
  const rotationAngle = map.verticalRotation ?? 0
  const rotationCosine = Math.abs(Math.cos(rotationAngle))
  const rotationSine = Math.abs(Math.sin(rotationAngle))
  const rotatedWidth = rotationCosine * map.imageWidth + rotationSine * map.imageHeight
  const rotatedHeight = rotationSine * map.imageWidth + rotationCosine * map.imageHeight

  const eventPoint = (event: PointerEvent<SVGSVGElement>) => {
    const matrix = event.currentTarget.getScreenCTM()
    if (!matrix) return null
    const viewPoint = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    const centeredPoint = rotatePointAroundCenter(
      { x: viewPoint.x, y: viewPoint.y },
      { x: rotatedWidth / 2, y: rotatedHeight / 2 },
      -rotationAngle,
    )
    const pixelX = centeredPoint.x + (map.imageWidth - rotatedWidth) / 2
    const pixelY = centeredPoint.y + (map.imageHeight - rotatedHeight) / 2
    if (pixelX < 0 || pixelX > map.imageWidth || pixelY < 0 || pixelY > map.imageHeight) return null
    return pixelToMap(pixelX, pixelY, map)
  }

  const toRect = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    minX: Number(Math.min(a.x, b.x).toFixed(2)),
    minY: Number(Math.min(a.y, b.y).toFixed(2)),
    maxX: Number(Math.max(a.x, b.x).toFixed(2)),
    maxY: Number(Math.max(a.y, b.y).toFixed(2)),
  })

  const pointerDown = (event: PointerEvent<SVGSVGElement>) => {
    const point = eventPoint(event)
    if (!point) return
    if (interactionMode === 'POINT') {
      onPointPick?.(point)
      return
    }
    if (interactionMode === 'RECT') {
      event.currentTarget.setPointerCapture(event.pointerId)
      if (rectClickCorner1.current) {
        onRectChange?.(toRect(rectClickCorner1.current, point))
        rectClickCorner1.current = null
        rectStart.current = null
        return
      }
      rectStart.current = point
      onRectChange?.(toRect(point, point))
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStart.current = point
    onDraftChange?.({ ...point, yaw: robot?.yaw ?? 0 })
  }

  const pointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const point = eventPoint(event)
    if (!point) return
    if (interactionMode === 'RECT') {
      if (rectStart.current) {
        onRectChange?.(toRect(rectStart.current, point))
      } else if (rectClickCorner1.current) {
        onRectChange?.(toRect(rectClickCorner1.current, point))
      }
      return
    }
    if (interactionMode === 'POINT' || !dragStart.current) return
    const dx = point.x - dragStart.current.x
    const dy = point.y - dragStart.current.y
    const yaw = Math.hypot(dx, dy) > map.resolution
      ? Math.atan2(dy, dx)
      : robot?.yaw ?? 0
    onDraftChange?.({ ...dragStart.current, yaw })
  }

  const pointerUp = (event: PointerEvent<SVGSVGElement>) => {
    dragStart.current = null
    if (interactionMode === 'RECT' && rectStart.current) {
      const point = eventPoint(event)
      if (point && Math.hypot(point.x - rectStart.current.x, point.y - rectStart.current.y) < 0.12) {
        // Short click: keep corner 1 and let user move & click corner 2.
        rectClickCorner1.current = rectStart.current
      } else {
        if (point) onRectChange?.(toRect(rectStart.current, point))
        rectClickCorner1.current = null
      }
      rectStart.current = null
    }
  }

  const zoneStyle = (zoneType: string) => {
    const t = zoneType.toUpperCase()
    if (t === 'KEEP_OUT') return { fill: 'rgba(220, 38, 38, 0.22)', stroke: '#dc2626' }
    if (t === 'SPEED_LIMIT') return { fill: 'rgba(217, 119, 6, 0.22)', stroke: '#d97706' }
    return { fill: 'rgba(124, 58, 237, 0.20)', stroke: '#7c3aed' }
  }

  const endpointColor = (endpointType: string) => {
    const t = endpointType.toUpperCase()
    if (t === 'CHARGER') return '#16a34a'
    if (t === 'PARK') return '#075ed3'
    return '#475569'
  }

  const pathPixels = path?.map((point) => mapToPixel(point.x, point.y, map))
  const robotPixel = robot ? mapToPixel(robot.x, robot.y, map) : null
  const draftPixel = draft ? mapToPixel(draft.x, draft.y, map) : null
  const safeZoom = Math.max(1, Math.min(4, zoom))
  const viewW = rotatedWidth / safeZoom
  const viewH = rotatedHeight / safeZoom
  const viewX = (rotatedWidth - viewW) / 2
  const viewY = (rotatedHeight - viewH) / 2

  return (
    <svg
      className="h-full min-h-0 w-full touch-none cursor-crosshair select-none"
      viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onPointerCancel={() => { dragStart.current = null; rectStart.current = null }}
      role="application"
      aria-label="Bản đồ điều hướng robot"
    >
      <g transform={`translate(${rotatedWidth / 2} ${rotatedHeight / 2}) rotate(${(rotationAngle * 180) / Math.PI}) translate(${-map.imageWidth / 2} ${-map.imageHeight / 2})`}>
      {map.occupancyImage ? (
        <image href={map.occupancyImage} width={map.imageWidth} height={map.imageHeight} preserveAspectRatio="none" className="[image-rendering:pixelated]" />
      ) : (
        <>
          <rect width={map.imageWidth} height={map.imageHeight} fill="#e8edf0" />
          {map.obstacles.map((obstacle, index) => (
            <rect key={`${obstacle.pixelX}-${obstacle.pixelY}-${index}`} x={obstacle.pixelX} y={obstacle.pixelY} width={obstacle.pixelWidth} height={obstacle.pixelHeight} fill="#334852" />
          ))}
        </>
      )}
      {showZones && zones?.map((z) => {
        const p1 = mapToPixel(z.minX, z.minY, map)
        const p2 = mapToPixel(z.maxX, z.maxY, map)
        const x = Math.min(p1.x, p2.x)
        const y = Math.min(p1.y, p2.y)
        const w = Math.max(0.5, Math.abs(p2.x - p1.x))
        const h = Math.max(0.5, Math.abs(p2.y - p1.y))
        const style = zoneStyle(z.zoneType)
        const active = highlightedZoneId === z.id
        const cx = x + w / 2
        const cy = y + h / 2
        const textDeg = (-rotationAngle * 180) / Math.PI
        return (
          <g
            key={z.id}
            className={interactionMode === 'POSE' && onZoneClick ? 'cursor-pointer' : undefined}
            onClick={(e) => {
              if (interactionMode === 'POSE' && onZoneClick) {
                e.stopPropagation()
                onZoneClick(z)
              }
            }}
          >
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill={style.fill}
              stroke={style.stroke}
              strokeWidth={active ? '0.9' : '0.45'}
              strokeDasharray={active ? undefined : '1.4 0.8'}
            />
            <text
              x={cx}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              transform={`rotate(${textDeg} ${cx} ${cy})`}
              fontSize="1.8"
              fontWeight="700"
              fill={style.stroke}
              style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: '0.45px' }}
            >
              {z.name}
            </text>
          </g>
        )
      })}
      {zoneDraft && (() => {
        const p1 = mapToPixel(zoneDraft.minX, zoneDraft.minY, map)
        const p2 = mapToPixel(zoneDraft.maxX, zoneDraft.maxY, map)
        const x = Math.min(p1.x, p2.x)
        const y = Math.min(p1.y, p2.y)
        const w = Math.max(0.5, Math.abs(p2.x - p1.x))
        const h = Math.max(0.5, Math.abs(p2.y - p1.y))
        const style = zoneStyle(zoneDraft.zoneType ?? 'KEEP_OUT')
        const cx = x + w / 2
        const cy = y + h / 2
        const textDeg = (-rotationAngle * 180) / Math.PI
        return (
          <g>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill={style.fill}
              stroke={style.stroke}
              strokeWidth="0.75"
              strokeDasharray="1.5 0.8"
            />
            {zoneDraft.name && (
              <text
                x={cx}
                y={cy}
                textAnchor="middle"
                dominantBaseline="central"
                transform={`rotate(${textDeg} ${cx} ${cy})`}
                fontSize="1.8"
                fontWeight="700"
                fill={style.stroke}
                style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: '0.45px' }}
              >
                {zoneDraft.name}
              </text>
            )}
          </g>
        )
      })()}
      {showEndpoints && endpoints && (() => {
        const textDeg = (-rotationAngle * 180) / Math.PI
        const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
        const offsets = [
          { dx: 0, dy: -2.4 },
          { dx: 0, dy: 3.1 },
          { dx: 3.2, dy: 0 },
          { dx: -3.2, dy: 0 },
        ]
        return endpoints.map((ep, idx) => {
          const pt = mapToPixel(ep.positionX, ep.positionY, map)
          const color = endpointColor(ep.endpointType)
          const active = highlightedEndpointId === ep.id
          const hovered = hoveredEpId === ep.id
          const isPrimary = ['WAIT', 'WAIT POINT', 'CHARGER', 'PARK'].includes(ep.endpointType.toUpperCase())
          const wantsLabel = active || hovered || isPrimary || showAllLabels

          let labelOffset = offsets[idx % offsets.length]
          let renderLabel = wantsLabel
          if (wantsLabel && !active && !hovered) {
            const estW = Math.max(6, ep.name.length * 1.05)
            const estH = 2.6
            let chosen: { dx: number; dy: number } | null = null
            for (const cand of offsets) {
              const bx = pt.x + cand.dx
              const by = pt.y + cand.dy
              const box = { x1: bx - estW / 2, y1: by - estH / 2, x2: bx + estW / 2, y2: by + estH / 2 }
              const overlaps = placedBoxes.some(
                (p) => !(box.x2 < p.x1 || box.x1 > p.x2 || box.y2 < p.y1 || box.y1 > p.y2),
              )
              if (!overlaps) {
                chosen = cand
                placedBoxes.push(box)
                break
              }
            }
            if (chosen) {
              labelOffset = chosen
            } else if (!isPrimary) {
              renderLabel = false
            }
          }

          return (
            <g
              key={ep.id}
              transform={`translate(${pt.x} ${pt.y})`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredEpId(ep.id)}
              onMouseLeave={() => setHoveredEpId((cur) => (cur === ep.id ? null : cur))}
              onClick={(e) => {
                if (interactionMode === 'POSE' && onEndpointClick) {
                  e.stopPropagation()
                  onEndpointClick(ep)
                }
              }}
            >
              <g transform={`rotate(${(-ep.theta * 180) / Math.PI})`}>
                <circle
                  r={active || hovered ? '1.9' : isPrimary ? '1.45' : '1.15'}
                  fill={active || hovered ? color : '#ffffff'}
                  stroke={color}
                  strokeWidth={active || hovered ? '0.65' : '0.45'}
                />
                <path d="M 0 0 L 2.3 0" stroke={active || hovered ? '#ffffff' : color} strokeWidth="0.45" />
              </g>
              {renderLabel && (
                <g transform={`rotate(${textDeg})`}>
                  <text
                    x={labelOffset.dx}
                    y={labelOffset.dy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={active || hovered ? '2.0' : '1.65'}
                    fontWeight="700"
                    fill={color}
                    style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: '0.45px' }}
                  >
                    {ep.name}
                  </text>
                </g>
              )}
            </g>
          )
        })
      })()}
      {pathPixels && pathPixels.length > 1 && (
        <polyline points={pathPixels.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#22c8f2" strokeWidth="0.8" strokeDasharray="1.5 1" />
      )}
      {draftPixel && draft && (() => {
        const dc = draftColor || '#faad37'
        return (
          <g transform={`translate(${draftPixel.x} ${draftPixel.y}) rotate(${(-draft.yaw * 180) / Math.PI})`}>
            <circle r="2" fill="rgba(255,255,255,0.75)" stroke={dc} strokeWidth="0.65" />
            <path d="M 0 0 L 5 0 M 5 0 L 3.5 -1 M 5 0 L 3.5 1" stroke={dc} strokeWidth="0.7" fill="none" />
          </g>
        )
      })()}
      {robotPixel && robot && (
        <g transform={`translate(${robotPixel.x} ${robotPixel.y}) rotate(${(-robot.yaw * 180) / Math.PI})`}>
          <circle r="2.3" fill="#ecfeff" stroke="#0891b2" strokeWidth="0.7" />
          <path d="M 2.8 0 L -1.5 -1.5 L -1.5 1.5 Z" fill="#0891b2" />
        </g>
      )}
      </g>
    </svg>
  )
}

import { useState } from 'react'
import type { MapEndpointRecord, MapZoneRecord, ShelfAnchorRecord } from '../api/mapAdminApi'

export interface VectorRobotMarker {
  id: string
  name?: string
  pose: { x: number; y: number; yaw: number }
  selected?: boolean
  scanning?: boolean
}

export interface VectorDraftPose {
  x: number
  y: number
  theta: number
  wallCollision?: boolean
  color?: string
}

interface MapVectorOverlayProps {
  width: number
  height: number
  resolution: number
  originX: number
  originY: number
  zones?: MapZoneRecord[]
  zoneDraft?: { x1: number; y1: number; x2: number; y2: number; zoneType?: 'KEEP_OUT' | 'NO_STOP' | 'SPEED_LIMIT' } | null
  endpoints?: MapEndpointRecord[]
  shelfAnchors?: ShelfAnchorRecord[]
  plannedPath?: Array<{ x: number; y: number }> | null
  robots?: VectorRobotMarker[]
  draftPose?: VectorDraftPose | null
  showLabels?: boolean
  showZones?: boolean
  compactEndpoints?: boolean
  highlightedEndpointId?: string | null
  highlightedZoneId?: string | null
  highlightedShelfId?: string | null
  onSelectRobot?: (robotId: string) => void
  onSelectEndpoint?: (endpoint: MapEndpointRecord) => void
  onSelectZone?: (zone: MapZoneRecord) => void
  onSelectShelfAnchor?: (anchor: ShelfAnchorRecord) => void
}

const SCALE = 10

export function MapVectorOverlay({
  width,
  height,
  resolution,
  originX,
  originY,
  zones = [],
  zoneDraft = null,
  endpoints = [],
  shelfAnchors = [],
  plannedPath = null,
  robots = [],
  draftPose = null,
  showLabels = true,
  showZones = true,
  compactEndpoints = false,
  highlightedEndpointId = null,
  highlightedZoneId = null,
  highlightedShelfId = null,
  onSelectRobot,
  onSelectEndpoint,
  onSelectZone,
  onSelectShelfAnchor,
}: MapVectorOverlayProps) {
  const [hoveredEndpointId, setHoveredEndpointId] = useState<string | null>(null)
  if (width <= 0 || height <= 0 || resolution <= 0) return null

  const toSvg = (wx: number, wy: number) => ({
    x: ((wx - originX) / resolution) * SCALE,
    y: (height - (wy - originY) / resolution) * SCALE,
  })

  const robotRadius = Math.max(2.5 * SCALE, (0.3 / resolution) * SCALE)
  const endpointRadius = Math.max(1.8 * SCALE, (0.16 / resolution) * SCALE)
  const compactDotRadius = Math.max(0.75 * SCALE, (0.065 / resolution) * SCALE)
  const labelFontSize = Math.max(11, Math.min(18, Math.round(width * SCALE * 0.018)))

  return (
    <svg
      viewBox={`0 0 ${width * SCALE} ${height * SCALE}`}
      className="pointer-events-none absolute inset-0 h-full w-full select-none"
      preserveAspectRatio="none"
    >
      <defs>
        <pattern
          id="keepout-hatch"
          width={SCALE * 2}
          height={SCALE * 2}
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <line x1="0" y1="0" x2="0" y2={SCALE * 2} stroke="rgba(220, 38, 38, 0.28)" strokeWidth={3} />
        </pattern>
      </defs>

      {/* Zones */}
      {showZones && zones.map((z) => {
        const p1 = toSvg(z.minX, z.maxY)
        const p2 = toSvg(z.maxX, z.minY)
        const rx = Math.min(p1.x, p2.x)
        const ry = Math.min(p1.y, p2.y)
        const rw = Math.abs(p2.x - p1.x)
        const rh = Math.abs(p2.y - p1.y)
        const isKeepout = z.zoneType === 'KEEP_OUT' || z.zoneType === 'KEEPOUT'
        const isHighlighted = highlightedZoneId === z.id
        const strokeColor = isKeepout ? '#dc2626' : '#d97706'
        const zoneLabel = isKeepout ? `${z.name} (Cấm)` : `${z.name} (${z.maxSpeed}m/s)`
        return (
          <g
            key={z.id}
            className={onSelectZone ? 'pointer-events-auto cursor-pointer' : undefined}
            onClick={
              onSelectZone
                ? (e) => {
                    e.stopPropagation()
                    onSelectZone(z)
                  }
                : undefined
            }
          >
            <rect
              x={rx}
              y={ry}
              width={rw}
              height={rh}
              fill={
                isKeepout
                  ? compactEndpoints
                    ? 'rgba(239, 68, 68, 0.12)'
                    : 'rgba(239, 68, 68, 0.20)'
                  : compactEndpoints
                    ? 'rgba(245, 158, 11, 0.14)'
                    : 'rgba(245, 158, 11, 0.24)'
              }
              stroke={strokeColor}
              strokeWidth={isHighlighted ? 3 : 1.75}
              vectorEffect="non-scaling-stroke"
            />
            {isKeepout && (
              <rect x={rx} y={ry} width={rw} height={rh} fill="url(#keepout-hatch)" />
            )}
            {showLabels && rw > labelFontSize * 1.5 && (
              <g transform={`translate(${rx + 4}, ${ry + labelFontSize + 2})`}>
                <text
                  fontSize={labelFontSize * 0.88}
                  fontWeight={700}
                  fill={isKeepout ? '#991b1b' : '#92400e'}
                  stroke="#ffffff"
                  strokeWidth={3}
                  paintOrder="stroke"
                >
                  {zoneLabel}
                </text>
              </g>
            )}
          </g>
        )
      })}

      {/* Zone Draft */}
      {zoneDraft && (() => {
        const p1 = toSvg(Math.min(zoneDraft.x1, zoneDraft.x2), Math.max(zoneDraft.y1, zoneDraft.y2))
        const p2 = toSvg(Math.max(zoneDraft.x1, zoneDraft.x2), Math.min(zoneDraft.y1, zoneDraft.y2))
        const isKeepout = (zoneDraft.zoneType ?? 'KEEP_OUT') === 'KEEP_OUT'
        return (
          <rect
            x={p1.x}
            y={p1.y}
            width={Math.abs(p2.x - p1.x)}
            height={Math.abs(p2.y - p1.y)}
            fill={isKeepout ? 'rgba(239, 68, 68, 0.18)' : 'rgba(245, 158, 11, 0.22)'}
            stroke={isKeepout ? '#dc2626' : '#d97706'}
            strokeWidth={2}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
        )
      })()}

      {/* Shelf Anchors (connect startEndpoint <-> endEndpoint) */}
      {shelfAnchors.map((a) => {
        const startEp = endpoints.find((e) => e.id === a.startEndpointId)
        const endEp = endpoints.find((e) => e.id === a.endEndpointId)
        if (!startEp || !endEp) return null
        const p1 = toSvg(startEp.positionX, startEp.positionY)
        const p2 = toSvg(endEp.positionX, endEp.positionY)
        const isHighlighted = highlightedShelfId === a.shelfId
        const isSamePoint = startEp.id === endEp.id
        const midX = (p1.x + p2.x) / 2
        const midY = (p1.y + p2.y) / 2
        const shelfLabel = a.shelfName ?? 'Kệ sách'
        const fontSize = labelFontSize * 0.74
        const pillH = fontSize * 1.65
        const pillW = Math.min(width * SCALE * 0.35, Math.max(fontSize * 3.5, shelfLabel.length * fontSize * 0.62 + fontSize * 1.3))
        return (
          <g
            key={a.id}
            className={onSelectShelfAnchor ? 'pointer-events-auto cursor-pointer' : undefined}
            onClick={
              onSelectShelfAnchor
                ? (e) => {
                    e.stopPropagation()
                    onSelectShelfAnchor(a)
                  }
                : undefined
            }
          >
            {isSamePoint ? (
              <circle
                cx={p1.x}
                cy={p1.y}
                r={endpointRadius * 1.8}
                fill="none"
                stroke={isHighlighted ? '#0f766e' : '#0d9488'}
                strokeWidth={isHighlighted ? 3 : 2}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={isHighlighted ? '#0f766e' : '#0d9488'}
                strokeWidth={isHighlighted ? 3.5 : 2.25}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {showLabels && (
              <g transform={`translate(${midX}, ${midY + (isSamePoint ? endpointRadius * 2.2 : 0)})`}>
                <rect
                  x={-pillW / 2}
                  y={-pillH / 2}
                  width={pillW}
                  height={pillH}
                  rx={4}
                  fill={isHighlighted ? '#0f766e' : 'rgba(13, 148, 136, 0.92)'}
                  stroke="#ffffff"
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                />
                <text
                  x={0}
                  y={0}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={fontSize}
                  fontWeight={600}
                  fill="#ffffff"
                >
                  {shelfLabel}
                </text>
              </g>
            )}
          </g>
        )
      })}

      {/* Planned Path */}
      {plannedPath && plannedPath.length > 1 && (
        <polyline
          fill="none"
          stroke="#0ea5e9"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          points={plannedPath
            .map((pt) => {
              const p = toSvg(pt.x, pt.y)
              return `${p.x},${p.y}`
            })
            .join(' ')}
        />
      )}

      {/* Endpoints (adapted from OperationsMap2D marker style) */}
      {endpoints.map((ep) => {
        const p = toSvg(ep.positionX, ep.positionY)
        const color =
          ep.endpointType === 'CHARGER'
            ? '#16a34a'
            : ep.endpointType === 'PARK'
              ? '#075ed3'
              : '#475569'
        const deg = (-ep.theta * 180) / Math.PI
        const isPrimary = ep.endpointType === 'CHARGER' || ep.endpointType === 'PARK'
        const isHighlighted = highlightedEndpointId === ep.id
        const isHovered = compactEndpoints && hoveredEndpointId === ep.id
        const showDetailedMarker = !compactEndpoints || isHighlighted || isHovered
        const showEpLabel = showLabels || isHighlighted || isHovered
        const r = showDetailedMarker
          ? isHighlighted
            ? endpointRadius * 1.35
            : isPrimary
              ? endpointRadius * 1.1
              : endpointRadius * 0.92
          : isPrimary
            ? compactDotRadius * 1.25
            : compactDotRadius
        return (
          <g
            key={ep.id}
            transform={`translate(${p.x}, ${p.y})`}
            className={
              onSelectEndpoint || compactEndpoints
                ? 'pointer-events-auto cursor-pointer'
                : undefined
            }
            onMouseEnter={compactEndpoints ? () => setHoveredEndpointId(ep.id) : undefined}
            onMouseLeave={
              compactEndpoints
                ? () => setHoveredEndpointId((prev) => (prev === ep.id ? null : prev))
                : undefined
            }
            onClick={
              onSelectEndpoint
                ? (e) => {
                    e.stopPropagation()
                    onSelectEndpoint(ep)
                  }
                : undefined
            }
          >
            {(isHighlighted || isHovered) && (
              <circle
                cx={0}
                cy={0}
                r={r * 1.6}
                fill="rgba(255,255,255,0.45)"
                stroke={color}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {showDetailedMarker ? (
              <g transform={`rotate(${deg})`}>
                <circle
                  cx={0}
                  cy={0}
                  r={r}
                  fill={isHighlighted ? color : '#ffffff'}
                  stroke={color}
                  strokeWidth={isHighlighted ? 2.6 : 2}
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1={0}
                  y1={0}
                  x2={r * 1.75}
                  y2={0}
                  stroke={color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                {isHighlighted && (
                  <line
                    x1={0}
                    y1={0}
                    x2={r * 0.85}
                    y2={0}
                    stroke="#ffffff"
                    strokeWidth={2}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </g>
            ) : (
              <circle
                cx={0}
                cy={0}
                r={r}
                fill={color}
                fillOpacity={isPrimary ? 0.92 : 0.72}
                stroke="#ffffff"
                strokeWidth={1.75}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {showEpLabel && (() => {
              const fontSize = labelFontSize * 0.78
              const pillH = fontSize * 1.75
              const pillW = Math.min(width * SCALE * 0.35, Math.max(fontSize * 3.8, ep.name.length * fontSize * 0.62 + fontSize * 1.4))
              const pillY = -r * 1.35 - pillH
              return (
                <g>
                  <rect
                    x={-pillW / 2}
                    y={pillY}
                    width={pillW}
                    height={pillH}
                    rx={pillH / 2}
                    fill={isHighlighted ? color : 'rgba(15, 23, 42, 0.9)'}
                    stroke={isHighlighted ? '#ffffff' : 'rgba(255, 255, 255, 0.85)'}
                    strokeWidth={1.25}
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={0}
                    y={pillY + pillH / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={fontSize}
                    fontWeight={600}
                    fill="#ffffff"
                  >
                    {ep.name}
                  </text>
                </g>
              )
            })()}
          </g>
        )
      })}

      {/* Draft Pose (0.3m footprint + arrow) */}
      {draftPose && (() => {
        const p = toSvg(draftPose.x, draftPose.y)
        const stroke = draftPose.wallCollision ? '#dc2626' : draftPose.color ?? '#0284c7'
        const fill = draftPose.wallCollision ? 'rgba(220, 38, 38, 0.22)' : 'rgba(2, 132, 199, 0.2)'
        const deg = (-draftPose.theta * 180) / Math.PI
        return (
          <g transform={`translate(${p.x}, ${p.y}) rotate(${deg})`}>
            <circle
              cx={0}
              cy={0}
              r={robotRadius}
              fill={fill}
              stroke={stroke}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
            <polygon
              points={`${robotRadius * 0.95},0 ${-robotRadius * 0.35},${-robotRadius * 0.45} ${-robotRadius * 0.15},0 ${-robotRadius * 0.35},${robotRadius * 0.45}`}
              fill={stroke}
            />
          </g>
        )
      })()}

      {/* Robots (Crisk Vector Icons) */}
      {robots.map((robot) => {
        const p = toSvg(robot.pose.x, robot.pose.y)
        const deg = (-robot.pose.yaw * 180) / Math.PI
        const isSelected = Boolean(robot.selected)
        const bodyFill = isSelected ? '#0284c7' : '#2563eb'

        return (
          <g
            key={robot.id}
            transform={`translate(${p.x}, ${p.y})`}
            className={onSelectRobot ? 'pointer-events-auto cursor-pointer' : undefined}
            onClick={
              onSelectRobot
                ? (e) => {
                    e.stopPropagation()
                    onSelectRobot(robot.id)
                  }
                : undefined
            }
          >
            {(isSelected || robot.scanning) && (
              <circle
                cx={0}
                cy={0}
                r={robotRadius * 1.45}
                fill="rgba(14, 165, 233, 0.18)"
                stroke="#38bdf8"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            )}
            <g transform={`rotate(${deg})`}>
              <circle
                cx={0}
                cy={0}
                r={robotRadius}
                fill={bodyFill}
                stroke="#ffffff"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
              {/* Forward Heading Chevron */}
              <polygon
                points={`${robotRadius * 0.72},0 ${-robotRadius * 0.32},${-robotRadius * 0.44} ${-robotRadius * 0.12},0 ${-robotRadius * 0.32},${robotRadius * 0.44}`}
                fill="#ffffff"
              />
            </g>
          </g>
        )
      })}
    </svg>
  )
}

import { useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  Navigation,
  Play,
  Plus,
  QrCode,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react'
import type { WorkflowStudioEdge, WorkflowStudioNode } from './workflowGraphModel'

type WorkflowStateGraphProps = {
  nodes: WorkflowStudioNode[]
  edges: WorkflowStudioEdge[]
  selectedKey: string | null
  onSelectNode: (key: string) => void
  editable?: boolean
  showStepNumbers?: boolean
  fillContainer?: boolean
  preventEndRemoval?: boolean
  onDropStep?: (stepType: string, insertIndex?: number) => void
  onMoveStep?: (key: string, direction: 'up' | 'down') => void
  onRemoveStep?: (key: string) => void
}

const NODE_WIDTH = 276
const NODE_HEIGHT = 98
const COL_GAP = 104
const ROW_GAP = 56
const CANVAS_PAD_X = 36
const START_HEIGHT = 40
const START_GAP = 36

type StepVisualStyle = {
  accentBorder: string
  iconBg: string
  iconColor: string
  badgeBg: string
  badgeText: string
  label: string
  Icon: typeof Navigation
}

function getStepVisual(node: WorkflowStudioNode): StepVisualStyle {
  switch (node.type) {
    case 'MOVE':
      return {
        accentBorder: 'border-l-[#2563eb]',
        iconBg: 'bg-[#eff6ff]',
        iconColor: 'text-[#2563eb]',
        badgeBg: 'bg-[#dbeafe]',
        badgeText: 'text-[#1d4ed8]',
        label: 'Di chuyển',
        Icon: Navigation,
      }
    case 'NOTIFY':
      return {
        accentBorder: 'border-l-[#7c3aed]',
        iconBg: 'bg-[#f5f3ff]',
        iconColor: 'text-[#7c3aed]',
        badgeBg: 'bg-[#ede9fe]',
        badgeText: 'text-[#6d28d9]',
        label: 'Thông báo TTS',
        Icon: Volume2,
      }
    case 'WAIT':
      return {
        accentBorder: 'border-l-[#d97706]',
        iconBg: 'bg-[#fffbeb]',
        iconColor: 'text-[#d97706]',
        badgeBg: 'bg-[#fef3c7]',
        badgeText: 'text-[#b45309]',
        label: 'Chờ',
        Icon: Clock,
      }
    case 'OPEN_CAMERA':
    case 'CAPTURE_IMAGE':
      return {
        accentBorder: 'border-l-[#059669]',
        iconBg: 'bg-[#ecfdf5]',
        iconColor: 'text-[#059669]',
        badgeBg: 'bg-[#d1fae5]',
        badgeText: 'text-[#047857]',
        label: node.type === 'OPEN_CAMERA' ? 'Mở camera' : 'Chụp ảnh',
        Icon: Camera,
      }
    case 'SCAN':
      return {
        accentBorder: 'border-l-[#0891b2]',
        iconBg: 'bg-[#ecfeff]',
        iconColor: 'text-[#0891b2]',
        badgeBg: 'bg-[#cffafe]',
        badgeText: 'text-[#0e7490]',
        label: 'Quét QR',
        Icon: QrCode,
      }
    case 'EVALUATE':
      return {
        accentBorder: 'border-l-[#4f46e5]',
        iconBg: 'bg-[#eef2ff]',
        iconColor: 'text-[#4f46e5]',
        badgeBg: 'bg-[#e0e7ff]',
        badgeText: 'text-[#4338ca]',
        label: 'Điều kiện',
        Icon: GitBranch,
      }
    case 'PROCESS_DATA':
      return {
        accentBorder: 'border-l-[#475569]',
        iconBg: 'bg-[#f1f5f9]',
        iconColor: 'text-[#475569]',
        badgeBg: 'bg-[#e2e8f0]',
        badgeText: 'text-[#334155]',
        label: 'Xử lý dữ liệu',
        Icon: Cpu,
      }
    case 'END':
      if (node.isFailureTerminal) {
        return {
          accentBorder: 'border-l-[#dc2626]',
          iconBg: 'bg-[#fef2f2]',
          iconColor: 'text-[#dc2626]',
          badgeBg: 'bg-[#fee2e2]',
          badgeText: 'text-[#b91c1c]',
          label: 'Kết thúc lỗi',
          Icon: XCircle,
        }
      }
      return {
        accentBorder: 'border-l-[#16a34a]',
        iconBg: 'bg-[#f0fdf4]',
        iconColor: 'text-[#16a34a]',
        badgeBg: 'bg-[#dcfce7]',
        badgeText: 'text-[#15803d]',
        label: 'Hoàn thành',
        Icon: CheckCircle2,
      }
    default:
      return {
        accentBorder: 'border-l-[#64748b]',
        iconBg: 'bg-[#f8fafc]',
        iconColor: 'text-[#64748b]',
        badgeBg: 'bg-[#f1f5f9]',
        badgeText: 'text-[#475569]',
        label: node.type,
        Icon: AlertTriangle,
      }
  }
}

function getNodePreview(node: WorkflowStudioNode): string {
  const p = node.params
  if (node.type === 'MOVE') {
    const maxSpeed = typeof p.max_speed === 'number' ? p.max_speed : null
    return maxSpeed !== null ? `Tối đa ${maxSpeed} m/s` : 'Tốc độ mặc định'
  }
  if (node.type === 'NOTIFY') {
    const content = typeof p.content === 'string' ? p.content : typeof p.message === 'string' ? p.message : ''
    return content || 'Chưa có nội dung thông báo'
  }
  if (node.type === 'WAIT') {
    const sec = typeof p.time === 'number'
      ? p.time
      : typeof p.seconds === 'number'
        ? p.seconds
        : 3
    return `Đợi ${sec} giây`
  }
  if (node.type === 'END') {
    const msg = typeof p.message === 'string' ? p.message : ''
    return msg || (node.isFailureTerminal ? 'Trạng thái: FAILED' : 'Trạng thái: SUCCEEDED')
  }
  return node.description || `Step ${node.stepId}`
}

function getNodeCoords(node: WorkflowStudioNode) {
  const x = CANVAS_PAD_X + node.col * (NODE_WIDTH + COL_GAP)
  const y = 24 + START_HEIGHT + START_GAP + node.row * (NODE_HEIGHT + ROW_GAP)
  return { x, y }
}

export function WorkflowStateGraph({
  nodes,
  edges,
  selectedKey,
  onSelectNode,
  editable = false,
  showStepNumbers = false,
  fillContainer = false,
  preventEndRemoval = false,
  onDropStep,
  onMoveStep,
  onRemoveStep,
}: WorkflowStateGraphProps) {
  const [dragOverCanvas, setDragOverCanvas] = useState(false)
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null)
  const maxCol = nodes.reduce((max, n) => Math.max(max, n.col), 0)
  const maxRow = nodes.reduce((max, n) => Math.max(max, n.row), 0)
  const canvasWidth = CANVAS_PAD_X * 2 + (maxCol + 1) * NODE_WIDTH + maxCol * COL_GAP
  const canvasHeight = 24 + START_HEIGHT + START_GAP + (maxRow + 1) * NODE_HEIGHT + maxRow * ROW_GAP + 48

  const nodeMap = new Map(nodes.map((n) => [n.key, n]))
  const firstNode = nodes.find((n) => n.col === 0 && n.row === 0) ?? nodes[0]
  const startCenterX = CANVAS_PAD_X + NODE_WIDTH / 2

  const handleCanvasDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!editable) return
    if (event.dataTransfer.types.includes('application/x-libot-step-type')) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setDragOverCanvas(true)
    }
  }

  const handleCanvasDrop = (event: React.DragEvent<HTMLDivElement>, insertIndex?: number) => {
    if (!editable || !onDropStep) return
    const stepType = event.dataTransfer.getData('application/x-libot-step-type')
    setDragOverCanvas(false)
    setDragOverSlot(null)
    if (!stepType) return
    event.preventDefault()
    event.stopPropagation()
    onDropStep(stepType, insertIndex)
  }

  return (
    <div
      onDragOver={handleCanvasDragOver}
      onDragLeave={() => setDragOverCanvas(false)}
      onDrop={(event) => handleCanvasDrop(event)}
      className={`relative h-full ${fillContainer ? 'min-h-0' : 'min-h-[540px]'} w-full overflow-auto rounded-lg border bg-[#faf9fd] bg-[radial-gradient(#d5d9e5_1px,transparent_1px)] [background-size:18px_18px] transition ${
        dragOverCanvas ? 'border-primary ring-2 ring-primary/20' : 'border-[#d9dce5]'
      }`}
    >
      <div
        className="relative mx-auto"
        style={{ width: `${canvasWidth}px`, height: `${canvasHeight}px` }}
      >
        <svg
          width={canvasWidth}
          height={canvasHeight}
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
        >
          <defs>
            <marker id="arrow-success" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#64748b" />
            </marker>
            <marker id="arrow-error" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#e11d48" />
            </marker>
            <marker id="arrow-timeout" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#d97706" />
            </marker>
          </defs>

          {firstNode && (
            <line
              x1={startCenterX}
              y1={24 + START_HEIGHT}
              x2={getNodeCoords(firstNode).x + NODE_WIDTH / 2}
              y2={getNodeCoords(firstNode).y - 2}
              stroke="#64748b"
              strokeWidth={1.75}
              markerEnd="url(#arrow-success)"
            />
          )}

          {edges.map((edge, edgeIdx) => {
            const from = nodeMap.get(edge.fromKey)
            const to = nodeMap.get(edge.toKey)
            if (!from || !to) return null

            const f = getNodeCoords(from)
            const t = getNodeCoords(to)
            const isVerticalSameCol = from.col === to.col && to.row > from.row

            const stroke =
              edge.kind === 'error'
                ? '#e11d48'
                : edge.kind === 'timeout'
                  ? '#d97706'
                  : '#64748b'
            const marker =
              edge.kind === 'error'
                ? 'url(#arrow-error)'
                : edge.kind === 'timeout'
                  ? 'url(#arrow-timeout)'
                  : 'url(#arrow-success)'

            if (isVerticalSameCol) {
              const x1 = f.x + NODE_WIDTH / 2
              const y1 = f.y + NODE_HEIGHT
              const x2 = t.x + NODE_WIDTH / 2
              const y2 = t.y - 2
              const midY = (y1 + y2) / 2
              return (
                <g key={edge.id}>
                  <path
                    d={`M ${x1} ${y1} L ${x2} ${y2}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={1.75}
                    markerEnd={marker}
                  />
                  <rect x={x1 - 36} y={midY - 10} width={72} height={20} rx={10} fill="#ffffff" stroke="#e2e8f0" />
                  <text
                    x={x1}
                    y={midY + 4}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill={stroke}
                  >
                    {edge.label}
                  </text>
                </g>
              )
            }

            // Branching from main column to error/side column
            const x1 = f.x + NODE_WIDTH
            const yOffset = edge.kind === 'timeout' ? 14 : -10
            const y1 = f.y + NODE_HEIGHT / 2 + yOffset
            const x2 = t.x - 2
            const y2 = t.y + NODE_HEIGHT / 2 + (edgeIdx % 2 === 0 ? -8 : 8)
            const c1x = x1 + (x2 - x1) * 0.55
            const c2x = x2 - (x2 - x1) * 0.35
            const labelX = (x1 + x2) / 2
            const labelY = (y1 + y2) / 2

            return (
              <g key={edge.id}>
                <path
                  d={`M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={1.6}
                  strokeDasharray={edge.kind === 'timeout' ? '5 4' : undefined}
                  markerEnd={marker}
                />
                <rect x={labelX - 28} y={labelY - 10} width={56} height={19} rx={9.5} fill="#ffffff" stroke={stroke} strokeOpacity={0.35} />
                <text
                  x={labelX}
                  y={labelY + 3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill={stroke}
                >
                  {edge.label}
                </text>
              </g>
            )
          })}
        </svg>

        {/* Start Pill */}
        <div
          className="absolute flex items-center justify-center gap-1.5 rounded-full border border-[#cbd5e1] bg-white px-4 py-2 text-xs font-semibold text-[#1e293b] shadow-xs"
          style={{
            left: `${startCenterX - 58}px`,
            top: '24px',
            width: '116px',
            height: `${START_HEIGHT}px`,
          }}
        >
          <Play className="h-3.5 w-3.5 fill-primary text-primary" />
          Bắt đầu
        </div>

        {/* Step Nodes */}
        {nodes.map((node, nodeIndex) => {
          const { x, y } = getNodeCoords(node)
          const style = getStepVisual(node)
          const Icon = style.Icon
          const isSelected = node.key === selectedKey
          return (
            <div key={node.key}>
              {editable && (
                <div
                  onDragOver={(event) => {
                    if (event.dataTransfer.types.includes('application/x-libot-step-type')) {
                      event.preventDefault()
                      event.stopPropagation()
                      setDragOverSlot(nodeIndex)
                    }
                  }}
                  onDragLeave={() => setDragOverSlot((curr) => (curr === nodeIndex ? null : curr))}
                  onDrop={(event) => handleCanvasDrop(event, nodeIndex)}
                  style={{
                    left: `${x + 28}px`,
                    top: `${y - 22}px`,
                    width: `${NODE_WIDTH - 56}px`,
                    height: '18px',
                  }}
                  className={`absolute z-10 flex items-center justify-center rounded-full border border-dashed text-[10px] font-medium transition ${
                    dragOverSlot === nodeIndex
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-transparent text-transparent hover:border-[#cbd5e1] hover:bg-white/90 hover:text-[#64748b]'
                  }`}
                >
                  <Plus className="mr-0.5 h-3 w-3" />
                  Thả vào đây
                </div>
              )}

              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelectNode(node.key)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectNode(node.key)
                  }
                }}
                style={{
                  left: `${x}px`,
                  top: `${y}px`,
                  width: `${NODE_WIDTH}px`,
                  height: `${NODE_HEIGHT}px`,
                }}
                className={`group absolute flex cursor-pointer flex-col justify-between rounded-md border border-l-4 bg-white p-3.5 text-left transition ${style.accentBorder} ${
                  isSelected
                    ? 'border-primary ring-2 ring-primary/25 shadow-md'
                    : 'border-[#d9dce5] shadow-xs hover:border-[#b6bccb] hover:shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${style.iconBg}`}>
                      <Icon className={`h-4 w-4 ${style.iconColor}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {showStepNumbers ? (
                          <span
                            aria-label={`Bước ${node.stepSequence}`}
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary"
                          >
                            {node.stepSequence}
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] font-bold text-[#475569]">
                            {node.stepId}
                          </span>
                        )}
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${style.badgeBg} ${style.badgeText}`}>
                          {style.label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs font-semibold text-[#17181c]">
                        {node.name}
                      </p>
                    </div>
                  </div>

                  {editable && (
                    <div
                      className={`flex shrink-0 items-center gap-0.5 transition ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {onMoveStep && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onMoveStep(node.key, 'up')
                            }}
                            disabled={nodeIndex === 0}
                            title="Di chuyển lên"
                            className="rounded p-1 text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onMoveStep(node.key, 'down')
                            }}
                            disabled={nodeIndex === nodes.length - 1}
                            title="Di chuyển xuống"
                            className="rounded p-1 text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </>
                      )}
                      {onRemoveStep && nodes.length > 1 && !(preventEndRemoval && node.type === 'END') && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onRemoveStep(node.key)
                          }}
                          title="Xóa bước"
                          className="rounded p-1 text-[#64748b] hover:bg-[#fef2f2] hover:text-[#dc2626]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="truncate text-[11px] text-[#64748b]">
                  {getNodePreview(node)}
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

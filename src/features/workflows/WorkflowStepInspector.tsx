import { ArrowRight, ChevronDown, Lock, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react'
import type { EndpointRecord } from '@/lib/shelfApi'
import { SystemWorkflowCode } from '@/types/workflow'
import type { StepTransitions, WorkflowStudioNode } from './workflowGraphModel'

type WorkflowStepInspectorProps = {
  workflowType: string
  isStructureLocked: boolean
  node: WorkflowStudioNode | null
  endpoints?: EndpointRecord[]
  allStepIds?: string[]
  onChangeNode: (updates: {
    name?: string
    description?: string
    paramsPatch?: Record<string, unknown>
  }) => void
  onChangeTransitions?: (patch: Partial<StepTransitions>) => void
  onRemoveNode?: () => void
}

const inputClassName =
  'h-9 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none transition placeholder:text-[#858b98] focus:border-primary focus:ring-2 focus:ring-primary/15'
const selectClassName =
  'h-9 w-full appearance-none rounded-md border border-[#d7d9e2] bg-white px-3 pr-9 text-sm text-[#17181c] outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15'
const labelClassName = 'block text-xs font-medium text-[#475569]'

function getVariableChips(workflowType: string): { token: string; label: string }[] {
  const normalized = workflowType.trim().toUpperCase()
  if (normalized === SystemWorkflowCode.SearchAndGuideToBook) {
    return [
      { token: '${shelf_name}', label: 'Tên kệ / điểm đến' },
      { token: '${book_title}', label: 'Tên sách' },
      { token: '${endpoint_name}', label: 'Tên endpoint' },
    ]
  }
  if (normalized === SystemWorkflowCode.SearchAndGuideToFacility) {
    return [
      { token: '${facility_name}', label: 'Tên khu vực' },
      { token: '${endpoint_name}', label: 'Tên endpoint' },
    ]
  }
  return []
}

export function WorkflowStepInspector({
  workflowType,
  isStructureLocked,
  node,
  endpoints = [],
  allStepIds = [],
  onChangeNode,
  onChangeTransitions,
  onRemoveNode,
}: WorkflowStepInspectorProps) {
  if (!node) {
    return (
      <section
        aria-label="Chi tiết tham số bước"
        className="flex h-full min-h-[300px] items-center justify-center rounded-lg border border-[#d9dce5] bg-white p-6 text-center text-sm text-[#687386]"
      >
        Chọn một bước trên sơ đồ bên trái để xem và chỉnh sửa tham số.
      </section>
    )
  }

  const p = node.params
  const variableChips = getVariableChips(workflowType)

  const insertVariable = (token: string) => {
    const current = typeof p.content === 'string' ? p.content : ''
    const next = current ? `${current} ${token}` : token
    onChangeNode({ paramsPatch: { content: next } })
  }

  return (
    <section
      aria-label="Chi tiết tham số bước"
      className="flex h-full flex-col overflow-hidden rounded-lg border border-[#d9dce5] bg-white shadow-xs"
    >
      <div className="border-b border-[#e4e5ea] bg-[#faf9fc] px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary">
              <SlidersHorizontal className="h-3 w-3" />
              {node.stepId}
            </span>
            <span className="rounded-md bg-[#eef0f6] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              {node.type}
            </span>
          </div>
          {isStructureLocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4df] px-2.5 py-0.5 text-[11px] font-medium text-[#946200]">
              <Lock className="h-3 w-3" />
              Cố định cấu trúc
            </span>
          )}
        </div>
        <h3 className="mt-2 text-base font-semibold text-[#17181c]">{node.name}</h3>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <div className="space-y-3.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">
            Thông tin bước
          </h4>
          <div>
            <label htmlFor="step-name-input" className={labelClassName}>
              Tên hiển thị
            </label>
            <input
              id="step-name-input"
              type="text"
              value={node.name}
              onChange={(e) => onChangeNode({ name: e.target.value })}
              className={`${inputClassName} mt-1.5`}
            />
          </div>

          <div>
            <label htmlFor="step-desc-input" className={labelClassName}>
              Mô tả
            </label>
            <input
              id="step-desc-input"
              type="text"
              value={node.description}
              onChange={(e) => onChangeNode({ description: e.target.value })}
              placeholder="Ghi chú cho bước này..."
              className={`${inputClassName} mt-1.5`}
            />
          </div>
        </div>

        <div className="border-t border-[#eceef4] pt-4">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">
            Tham số thực thi
          </h4>

          {node.type === 'MOVE' && (
            <div className="mt-3 space-y-3.5">
              <div>
                <span className={labelClassName}>Tọa độ đích (target)</span>
                {typeof p.target === 'string' && p.target.includes('${') ? (
                  <div className="mt-1.5 rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-xs leading-relaxed text-[#475569]">
                    {`Tự động điền tọa độ thực tế từ DB (${p.target}) khi người dùng chọn điểm đến.`}
                  </div>
                ) : (
                  <div className="mt-1.5 space-y-2.5">
                    {endpoints.length > 0 && (
                      <div className="relative">
                        <select
                          aria-label="Chọn điểm trên bản đồ"
                          value=""
                          onChange={(e) => {
                            const selected = endpoints.find((ep) => ep.id === e.target.value)
                            if (selected) {
                              onChangeNode({
                                paramsPatch: {
                                  target: {
                                    x: selected.positionX,
                                    y: selected.positionY,
                                    theta: selected.theta,
                                  },
                                },
                              })
                            }
                          }}
                          className={selectClassName}
                        >
                          <option value="">-- Chọn nhanh từ danh sách Endpoint --</option>
                          {endpoints.map((ep) => (
                            <option key={ep.id} value={ep.id}>
                              {ep.name} ({ep.positionX.toFixed(2)}, {ep.positionY.toFixed(2)})
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                      </div>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      {(['x', 'y', 'theta'] as const).map((coord) => {
                        const targetObj =
                          p.target && typeof p.target === 'object' && !Array.isArray(p.target)
                            ? (p.target as Record<string, unknown>)
                            : {}
                        const val = typeof targetObj[coord] === 'number' ? (targetObj[coord] as number) : 0
                        return (
                          <div key={coord}>
                            <span className="text-[10px] font-semibold uppercase text-[#64748b]">
                              {coord}
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              value={val}
                              onChange={(e) =>
                                onChangeNode({
                                  paramsPatch: {
                                    target: {
                                      x: coord === 'x' ? Number(e.target.value) || 0 : Number(targetObj.x) || 0,
                                      y: coord === 'y' ? Number(e.target.value) || 0 : Number(targetObj.y) || 0,
                                      theta: coord === 'theta' ? Number(e.target.value) || 0 : Number(targetObj.theta) || 0,
                                    },
                                  },
                                })
                              }
                              className={`${inputClassName} mt-1 px-2 text-xs`}
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="move-speed" className={labelClassName}>
                  Chế độ tốc độ
                </label>
                <div className="relative mt-1.5">
                  <select
                    id="move-speed"
                    value={typeof p.speed_mode === 'string' ? p.speed_mode : 'SLOW_GUIDE'}
                    onChange={(e) => onChangeNode({ paramsPatch: { speed_mode: e.target.value } })}
                    className={selectClassName}
                  >
                    <option value="SLOW_GUIDE">SLOW_GUIDE — Dẫn đường chậm an toàn</option>
                    <option value="NORMAL">NORMAL — Tốc độ tiêu chuẩn</option>
                    <option value="FAST">FAST — Tốc độ nhanh</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                </div>
              </div>

              <div>
                <label htmlFor="move-obstacle" className={labelClassName}>
                  Xử lý vật cản
                </label>
                <div className="relative mt-1.5">
                  <select
                    id="move-obstacle"
                    value={typeof p.obstacle_policy === 'string' ? p.obstacle_policy : 'WAIT_RESUME'}
                    onChange={(e) => onChangeNode({ paramsPatch: { obstacle_policy: e.target.value } })}
                    className={selectClassName}
                  >
                    <option value="WAIT_RESUME">WAIT_RESUME — Chờ vật cản rồi đi tiếp</option>
                    <option value="REPLAN">REPLAN — Tự tìm đường tránh</option>
                    <option value="ABORT">ABORT — Dừng nếu gặp vật cản</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                </div>
              </div>

              <div>
                <label htmlFor="move-timeout" className={labelClassName}>
                  Thời gian tối đa (giây)
                </label>
                <input
                  id="move-timeout"
                  type="number"
                  min={10}
                  max={1800}
                  value={typeof p.timeout_sec === 'number' ? p.timeout_sec : 180}
                  onChange={(e) =>
                    onChangeNode({
                      paramsPatch: { timeout_sec: Math.max(1, Number(e.target.value) || 180) },
                    })
                  }
                  className={`${inputClassName} mt-1.5`}
                />
              </div>
            </div>
          )}

          {node.type === 'NOTIFY' && (
            <div className="mt-3 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="notify-channel" className={labelClassName}>
                    Kênh phát
                  </label>
                  <div className="relative mt-1.5">
                    <select
                      id="notify-channel"
                      value={typeof p.channel === 'string' ? p.channel : 'SPEAKER_TTS'}
                      onChange={(e) => onChangeNode({ paramsPatch: { channel: e.target.value } })}
                      className={selectClassName}
                    >
                      <option value="SPEAKER_TTS">SPEAKER_TTS (Loa & Mobile TTS)</option>
                      <option value="LIBRARIAN_WS">LIBRARIAN_WS (WebSocket)</option>
                      <option value="LOG">LOG (Chỉ ghi log)</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                  </div>
                </div>
                <div>
                  <label htmlFor="notify-msg-type" className={labelClassName}>
                    Loại thông báo
                  </label>
                  <div className="relative mt-1.5">
                    <select
                      id="notify-msg-type"
                      value={typeof p.message_type === 'string' ? p.message_type : 'INFO'}
                      onChange={(e) => onChangeNode({ paramsPatch: { message_type: e.target.value } })}
                      className={selectClassName}
                    >
                      <option value="INFO">INFO</option>
                      <option value="WARNING">WARNING</option>
                      <option value="ERROR">ERROR</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="notify-content" className={labelClassName}>
                  Nội dung thông báo / TTS
                </label>
                <textarea
                  id="notify-content"
                  rows={4}
                  value={typeof p.content === 'string' ? p.content : ''}
                  onChange={(e) => onChangeNode({ paramsPatch: { content: e.target.value } })}
                  placeholder="Nhập nội dung robot và mobile sẽ đọc khi tới bước này..."
                  className="mt-1.5 w-full resize-y rounded-md border border-[#d7d9e2] bg-white p-3 text-sm leading-relaxed text-[#17181c] outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </div>

              {variableChips.length > 0 && (
                <div className="rounded-md border border-[#e4e5ea] bg-[#faf9fd] p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Chèn biến dữ liệu động (tự thay khi chạy):
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {variableChips.map((chip) => (
                      <button
                        key={chip.token}
                        type="button"
                        onClick={() => insertVariable(chip.token)}
                        title={chip.label}
                        className="rounded-md border border-[#d7d9e2] bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-primary transition hover:border-primary hover:bg-primary/5"
                      >
                        + {chip.token}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {node.type === 'WAIT' && (
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="wait-seconds" className={labelClassName}>
                  Thời gian chờ (giây)
                </label>
                <input
                  id="wait-seconds"
                  type="number"
                  min={1}
                  max={600}
                  value={typeof p.seconds === 'number' ? p.seconds : 2}
                  onChange={(e) => {
                    const sec = Math.max(1, Number(e.target.value) || 1)
                    onChangeNode({ paramsPatch: { seconds: sec, timeout_sec: sec } })
                  }}
                  className={`${inputClassName} mt-1.5`}
                />
              </div>
            </div>
          )}

          {node.type === 'OPEN_CAMERA' && (
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="cam-fps" className={labelClassName}>
                  Tốc độ khung hình (fps)
                </label>
                <input
                  id="cam-fps"
                  type="number"
                  min={1}
                  max={30}
                  value={typeof p.fps === 'number' ? p.fps : 10}
                  onChange={(e) =>
                    onChangeNode({
                      paramsPatch: { fps: Math.min(30, Math.max(1, Number(e.target.value) || 10)) },
                    })
                  }
                  className={`${inputClassName} mt-1.5`}
                />
              </div>
            </div>
          )}

          {node.type === 'CAPTURE_IMAGE' && (
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="capture-prefix" className={labelClassName}>
                  Tiền tố tên file ảnh (filename_prefix)
                </label>
                <input
                  id="capture-prefix"
                  type="text"
                  value={typeof p.filename_prefix === 'string' ? p.filename_prefix : 'capture'}
                  onChange={(e) => onChangeNode({ paramsPatch: { filename_prefix: e.target.value } })}
                  className={`${inputClassName} mt-1.5`}
                />
              </div>
            </div>
          )}

          {node.type === 'END' && (
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="end-status" className={labelClassName}>
                  Trạng thái kết thúc
                </label>
                {isStructureLocked ? (
                  <div className="mt-1.5 rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 font-mono text-xs font-semibold text-[#334155]">
                    {typeof p.result_status === 'string' ? p.result_status : 'SUCCEEDED'}
                  </div>
                ) : (
                  <div className="relative mt-1.5">
                    <select
                      id="end-status"
                      value={typeof p.result_status === 'string' ? p.result_status : 'SUCCEEDED'}
                      onChange={(e) => onChangeNode({ paramsPatch: { result_status: e.target.value } })}
                      className={selectClassName}
                    >
                      <option value="SUCCEEDED">SUCCEEDED — Thành công</option>
                      <option value="FAILED">FAILED — Thất bại</option>
                      <option value="CANCELLED">CANCELLED — Đã hủy</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                  </div>
                )}
              </div>
              <div>
                <label htmlFor="end-message" className={labelClassName}>
                  Thông điệp kết thúc
                </label>
                <input
                  id="end-message"
                  type="text"
                  value={typeof p.message === 'string' ? p.message : ''}
                  onChange={(e) => onChangeNode({ paramsPatch: { message: e.target.value } })}
                  className={`${inputClassName} mt-1.5`}
                />
              </div>
            </div>
          )}

          {!['MOVE', 'NOTIFY', 'WAIT', 'OPEN_CAMERA', 'CAPTURE_IMAGE', 'END'].includes(node.type) && (
            <pre className="mt-3 max-h-48 overflow-auto rounded-md border border-[#e4e5ea] bg-[#f8fafc] p-3 font-mono text-[11px] text-[#334155]">
              {JSON.stringify(node.params, null, 2)}
            </pre>
          )}
        </div>

        {(!isStructureLocked && node.type !== 'END' && onChangeTransitions) ? (
          <div className="border-t border-[#eceef4] pt-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">
              Luồng chuyển tiếp
            </h4>
            <div className="mt-2.5 space-y-2.5">
              <div>
                <label htmlFor="tr-success" className={labelClassName}>
                  Khi thành công (on_success)
                </label>
                <div className="relative mt-1">
                  <select
                    id="tr-success"
                    value={node.transitions.on_success ?? ''}
                    onChange={(e) => onChangeTransitions({ on_success: e.target.value || undefined })}
                    className={selectClassName}
                  >
                    <option value="">-- Mặc định theo thứ tự --</option>
                    {allStepIds
                      .filter((sid) => sid !== node.stepId)
                      .map((sid) => (
                        <option key={sid} value={sid}>
                          {sid}
                        </option>
                      ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                </div>
              </div>

              <div>
                <label htmlFor="tr-error" className={labelClassName}>
                  Khi gặp lỗi (on_error)
                </label>
                <div className="relative mt-1">
                  <select
                    id="tr-error"
                    value={node.transitions.on_error ?? ''}
                    onChange={(e) => onChangeTransitions({ on_error: e.target.value || undefined })}
                    className={selectClassName}
                  >
                    <option value="">-- Không rẽ nhánh --</option>
                    {allStepIds
                      .filter((sid) => sid !== node.stepId)
                      .map((sid) => (
                        <option key={sid} value={sid}>
                          {sid}
                        </option>
                      ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                </div>
              </div>
            </div>
          </div>
        ) : (
          (node.transitions.on_success || node.transitions.on_error || node.transitions.on_timeout) && (
            <div className="border-t border-[#eceef4] pt-4">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">
                Luồng chuyển tiếp
              </h4>
              <div className="mt-2.5 space-y-1.5 text-xs">
                {node.transitions.on_success && (
                  <div className="flex items-center justify-between rounded-md border border-[#dcfce7] bg-[#f0fdf4] px-3 py-2 text-[#15803d]">
                    <span className="font-medium">Khi thành công</span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold">
                      <ArrowRight className="h-3 w-3" />
                      {node.transitions.on_success}
                    </span>
                  </div>
                )}
                {node.transitions.on_error && (
                  <div className="flex items-center justify-between rounded-md border border-[#fee2e2] bg-[#fef2f2] px-3 py-2 text-[#b91c1c]">
                    <span className="font-medium">Khi gặp lỗi</span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold">
                      <ArrowRight className="h-3 w-3" />
                      {node.transitions.on_error}
                    </span>
                  </div>
                )}
                {node.transitions.on_timeout && (
                  <div className="flex items-center justify-between rounded-md border border-[#fef3c7] bg-[#fffbeb] px-3 py-2 text-[#b45309]">
                    <span className="font-medium">Khi quá thời gian</span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold">
                      <ArrowRight className="h-3 w-3" />
                      {node.transitions.on_timeout}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {!isStructureLocked && onRemoveNode && (
          <div className="border-t border-[#eceef4] pt-4">
            <button
              type="button"
              onClick={onRemoveNode}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs font-semibold text-[#b91c1c] transition hover:bg-[#fee2e2]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa bước này khỏi luồng
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

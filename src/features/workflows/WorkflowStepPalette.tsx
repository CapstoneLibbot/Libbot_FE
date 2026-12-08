import {
  Camera,
  CheckCircle2,
  Clock,
  GripVertical,
  Navigation,
  Plus,
  Volume2,
} from 'lucide-react'

type StepPaletteItem = {
  type: string
  label: string
  description: string
  iconBg: string
  iconColor: string
  Icon: typeof Navigation
}

const PALETTE_ITEMS: StepPaletteItem[] = [
  {
    type: 'MOVE',
    label: 'Di chuyển (MOVE)',
    description: 'Điều hướng robot tới điểm chỉ định',
    iconBg: 'bg-[#eff6ff]',
    iconColor: 'text-[#2563eb]',
    Icon: Navigation,
  },
  {
    type: 'WAIT',
    label: 'Chờ (WAIT)',
    description: 'Tạm dừng theo số giây cấu hình',
    iconBg: 'bg-[#fffbeb]',
    iconColor: 'text-[#d97706]',
    Icon: Clock,
  },
  {
    type: 'NOTIFY',
    label: 'Thông báo (NOTIFY)',
    description: 'Phát loa TTS hoặc gửi thông báo',
    iconBg: 'bg-[#f5f3ff]',
    iconColor: 'text-[#7c3aed]',
    Icon: Volume2,
  },
  {
    type: 'OPEN_CAMERA',
    label: 'Mở camera (OPEN_CAMERA)',
    description: 'Khởi động luồng camera trên robot',
    iconBg: 'bg-[#ecfdf5]',
    iconColor: 'text-[#059669]',
    Icon: Camera,
  },
  {
    type: 'CAPTURE_IMAGE',
    label: 'Chụp ảnh (CAPTURE_IMAGE)',
    description: 'Chụp và lưu ảnh từ camera robot',
    iconBg: 'bg-[#ecfdf5]',
    iconColor: 'text-[#059669]',
    Icon: Camera,
  },
  {
    type: 'END',
    label: 'Kết thúc (END)',
    description: 'Đóng luồng với trạng thái kết quả',
    iconBg: 'bg-[#f0fdf4]',
    iconColor: 'text-[#16a34a]',
    Icon: CheckCircle2,
  },
]

type WorkflowStepPaletteProps = {
  allowedStepTypes?: string[]
  onAddStep: (stepType: string) => void
}

export function WorkflowStepPalette({
  allowedStepTypes,
  onAddStep,
}: WorkflowStepPaletteProps) {
  const allowedSet = allowedStepTypes?.length
    ? new Set(allowedStepTypes.map((t) => t.trim().toUpperCase()))
    : null

  const items = allowedSet
    ? PALETTE_ITEMS.filter((item) => allowedSet.has(item.type))
    : PALETTE_ITEMS

  return (
    <section
      aria-label="Danh sách bước có thể kéo thả"
      className="flex h-full flex-col overflow-hidden rounded-lg border border-[#d9dce5] bg-white shadow-xs"
    >
      <div className="border-b border-[#e4e5ea] bg-[#faf9fc] px-4 py-3.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
          Thư viện bước (Steps)
        </h2>
        <p className="mt-1 text-[11px] text-[#64748b]">
          Kéo thả vào sơ đồ hoặc bấm + để thêm bước.
        </p>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {items.map((item) => {
          const Icon = item.Icon
          return (
            <div
              key={item.type}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData('application/x-libot-step-type', item.type)
                event.dataTransfer.effectAllowed = 'copy'
              }}
              className="group flex cursor-grab items-center justify-between gap-2 rounded-md border border-[#e2e8f0] bg-white p-2.5 transition hover:border-primary/60 hover:bg-[#faf9fd] active:cursor-grabbing"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#94a3b8] group-hover:text-primary" />
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${item.iconBg}`}>
                  <Icon className={`h-3.5 w-3.5 ${item.iconColor}`} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#17181c]">
                    {item.label}
                  </p>
                  <p className="truncate text-[10px] text-[#64748b]">
                    {item.description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onAddStep(item.type)}
                title={`Thêm ${item.label}`}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#d7d9e2] bg-white text-[#475569] transition hover:border-primary hover:bg-primary hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}

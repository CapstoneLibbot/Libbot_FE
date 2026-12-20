/**
 * Từ điển nhãn và màu sắc hiển thị 100% tiếng Việt tự nhiên cho giao diện LiBot.
 * Tuyệt đối không đưa tên file (device.json), tên bảng DB hay thuật ngữ ROS lên UI chính.
 */

export interface UiBadgeMeta {
  label: string
  toneClass: string
}

export const PROVISIONING_STATE_META: Record<string, UiBadgeMeta> = {
  REGISTERED: {
    label: 'Chờ kết nối lần đầu',
    toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  ACTIVE: {
    label: 'Đã kích hoạt',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  DECOMMISSIONED: {
    label: 'Ngừng sử dụng',
    toneClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
}

export const CONNECTION_STATE_META: Record<string, UiBadgeMeta> = {
  ONLINE: {
    label: 'Trực tuyến',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  OFFLINE: {
    label: 'Ngoại tuyến',
    toneClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
}

export const LOCALIZATION_STATE_META: Record<string, UiBadgeMeta> = {
  LOCALIZED: {
    label: 'Đã xác định vị trí',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  LOCALIZING: {
    label: 'Đang tự động định vị...',
    toneClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  UNLOCALIZED: {
    label: 'Chưa xác định vị trí',
    toneClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
}

export const MAP_STATUS_META: Record<string, UiBadgeMeta> = {
  DRAFT: {
    label: 'Bản nháp (Chưa quét)',
    toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  READY: {
    label: 'Sẵn sàng',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ARCHIVED: {
    label: 'Đã lưu trữ',
    toneClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
}

export const ENDPOINT_TYPE_LABELS: Record<string, string> = {
  CHARGER: 'Trạm sạc',
  PARK: 'Điểm đỗ (Chờ)',
  WAYPOINT: 'Điểm dừng',
}

export const ZONE_TYPE_LABELS: Record<string, string> = {
  KEEP_OUT: 'Vùng cấm vào',
  NO_STOP: 'Vùng cấm dừng',
  SPEED_LIMIT: 'Vùng giới hạn tốc độ',
}

export const JOB_STATUS_META: Record<string, UiBadgeMeta> = {
  Pending: {
    label: 'Đang chờ',
    toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  PENDING: {
    label: 'Đang chờ',
    toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  QUEUED: {
    label: 'Đang chờ',
    toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  ACCEPTED: {
    label: 'Đã tiếp nhận',
    toneClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  Running: {
    label: 'Đang thực hiện',
    toneClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  RUNNING: {
    label: 'Đang thực hiện',
    toneClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  Completed: {
    label: 'Hoàn thành',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  COMPLETED: {
    label: 'Hoàn thành',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  SUCCEEDED: {
    label: 'Hoàn thành',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CANCELLING: {
    label: 'Đang hủy...',
    toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  CANCEL_REQUESTED: {
    label: 'Đang hủy...',
    toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  Cancelled: {
    label: 'Đã hủy',
    toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  CANCELLED: {
    label: 'Đã hủy',
    toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  Failed: {
    label: 'Thất bại',
    toneClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  FAILED: {
    label: 'Thất bại',
    toneClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
}

export const JOB_STEP_STATUS_META: Record<string, UiBadgeMeta> = {
  PENDING: {
    label: 'Chờ tới lượt',
    toneClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  RUNNING: {
    label: 'Đang thực hiện',
    toneClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  COMPLETED: {
    label: 'Hoàn thành',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  FAILED: {
    label: 'Thất bại',
    toneClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  SKIPPED: {
    label: 'Bỏ qua',
    toneClass: 'bg-slate-50 text-slate-400 border-slate-200',
  },
}

export const STEP_TYPE_LABELS: Record<string, string> = {
  PROCESS_DATA: 'Xử lý dữ liệu',
  EVALUATE: 'Kiểm tra điều kiện',
  MOVE: 'Di chuyển tới vị trí',
  SCAN: 'Quét kệ sách',
  CAPTURE_IMAGE: 'Chụp ảnh kiểm tra',
  NOTIFY: 'Phát thông báo',
  WAIT: 'Chờ xác nhận',
  END: 'Kết thúc quy trình',
}

export function isJobActiveStatus(status?: string | null): boolean {
  const s = (status ?? '').trim().toUpperCase()
  return s === 'PENDING' || s === 'QUEUED' || s === 'ACCEPTED' || s === 'RUNNING' || s === 'CANCELLING' || s === 'CANCEL_REQUESTED'
}

export function isJobTerminalSuccess(status?: string | null): boolean {
  const s = (status ?? '').trim().toUpperCase()
  return s === 'COMPLETED' || s === 'SUCCEEDED'
}

export function formatViDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

export const ROBOT_OPERATIONAL_LABELS = {
  RETURNING_PARK: 'Đang tự về điểm đỗ',
  CHARGER_QUEUED: 'Đang chờ trạm sạc (tại Điểm đỗ)',
  CHARGING: 'Đang sạc',
  LOW_BATTERY: 'Pin yếu',
} as const

export const UI_ACTION_LABELS = {
  DOWNLOAD_CONFIG: 'Tải tệp cấu hình kết nối',
  REISSUE_CONFIG: 'Tạo lại khóa kết nối',
  FACTORY_RESET: 'Đặt lại thiết bị gốc',
  DECOMMISSION: 'Ngừng sử dụng robot',
  SET_INITIAL_POSE: 'Chỉ định vị trí trên bản đồ',
  EMERGENCY_STOP: 'Dừng khẩn cấp',
  TEST_MOVE: 'Chạy thử tới điểm này',
  USE_ROBOT_POSE: 'Lấy vị trí robot hiện tại',
  TECHNICAL_DETAILS: 'Thông số kỹ thuật',
} as const

export function getMetaLabel(
  map: Record<string, UiBadgeMeta>,
  key?: string | null,
  fallback = 'Không xác định',
): UiBadgeMeta {
  if (!key) {
    return { label: fallback, toneClass: 'bg-slate-100 text-slate-600 border-slate-200' }
  }
  const normalized = key.trim()
  return (
    map[normalized] ??
    map[normalized.toUpperCase()] ?? {
      label: normalized,
      toneClass: 'bg-slate-100 text-slate-600 border-slate-200',
    }
  )
}

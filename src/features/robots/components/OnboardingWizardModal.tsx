import { useState } from 'react'
import { Check, CheckCircle2, Copy, Download, Loader2, Wifi, Terminal, X } from 'lucide-react'
import { downloadDeviceJsonFile } from '../api/robotAdminApi'
import type { DeviceJsonPayload, RobotSummaryRecord } from '../types/robotAdmin'
import { UI_ACTION_LABELS } from '@/shared/constants/libbotLabels'

interface OnboardingWizardModalProps {
  open: boolean
  robot: RobotSummaryRecord | null
  connectionPayload: DeviceJsonPayload | null
  onClose: () => void
  onGoToAssignMap: (robotId: string) => void
}

export function OnboardingWizardModal({
  open,
  robot,
  connectionPayload,
  onClose,
  onGoToAssignMap,
}: OnboardingWizardModalProps) {
  const [setupTab, setSetupTab] = useState<'hotspot' | 'ssh'>('hotspot')
  const [downloaded, setDownloaded] = useState(false)
  const [copied, setCopied] = useState(false)

  if (!open || !robot) return null

  const isConnected = robot.provisioning_state === 'ACTIVE'
  const sshCommand = `./scripts/provision_robot.sh ~/Downloads/device-${robot.serial_number.toLowerCase()}.json <IP_CUA_ROBOT>`

  const handleDownload = () => {
    if (!connectionPayload) return
    downloadDeviceJsonFile(connectionPayload, robot.serial_number)
    setDownloaded(true)
  }

  const handleCopySsh = async () => {
    await navigator.clipboard.writeText(sshCommand)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Hướng dẫn kết nối robot: {robot.name}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Số sê-ri: <span className="font-medium text-slate-700">{robot.serial_number}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {/* Step 1 */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
                  1
                </span>
                <h3 className="text-sm font-semibold text-slate-900">
                  {UI_ACTION_LABELS.DOWNLOAD_CONFIG}
                </h3>
              </div>
              {downloaded && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Check className="h-3.5 w-3.5" /> Đã tải xuống
                </span>
              )}
            </div>

            {connectionPayload ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  Tệp chứa khóa bảo mật riêng của robot và chỉ hiển thị 1 lần. Hãy lưu giữ cẩn thận.
                </p>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90"
                >
                  <Download className="h-4 w-4" />
                  {UI_ACTION_LABELS.DOWNLOAD_CONFIG}
                </button>
              </div>
            ) : (
              <p className="mt-2.5 text-xs text-amber-700">
                Tệp cấu hình kết nối chỉ được cấp 1 lần ngay khi tạo mới. Nếu bạn làm mất tệp, hãy đóng cửa sổ này và chọn{' '}
                <strong>••• → {UI_ACTION_LABELS.REISSUE_CONFIG}</strong>.
              </p>
            )}
          </div>

          {/* Step 2 */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
                2
              </span>
              <h3 className="text-sm font-semibold text-slate-900">
                Đưa cấu hình lên robot &amp; kết nối Wi-Fi thư viện
              </h3>
            </div>

            <div className="mt-3 flex gap-2 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setSetupTab('hotspot')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
                  setupTab === 'hotspot'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Wifi className="h-3.5 w-3.5" />
                Qua Wi-Fi của robot (Khuyên dùng)
              </button>
              <button
                type="button"
                onClick={() => setSetupTab('ssh')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
                  setupTab === 'ssh'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                Qua cáp / SSH (Kỹ thuật)
              </button>
            </div>

            {setupTab === 'hotspot' ? (
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs text-slate-600">
                <li>
                  Bật nguồn robot và dùng điện thoại/máy tính kết nối vào mạng Wi-Fi{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                    LIBBOT-SETUP
                  </code>
                  .
                </li>
                <li>
                  Mở trình duyệt truy cập{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                    http://192.168.4.1
                  </code>
                  , nhập mã PIN cài đặt và tải lên tệp cấu hình vừa tải ở Bước 1.
                </li>
                <li>Chọn mạng Wi-Fi của thư viện và nhập mật khẩu để robot lên mạng.</li>
              </ol>
            ) : (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-slate-600">
                  Chạy lệnh sau trên máy kỹ thuật đang cùng mạng với robot:
                </p>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-3 py-2.5 text-xs text-slate-100">
                  <code className="overflow-x-auto font-mono">{sshCommand}</code>
                  <button
                    type="button"
                    onClick={handleCopySsh}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-600"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Đã chép' : 'Sao chép'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Step 3 */}
          <div
            className={`rounded-xl border p-4 transition ${
              isConnected
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold text-white ${
                    isConnected ? 'bg-emerald-600' : 'bg-primary'
                  }`}
                >
                  3
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {isConnected
                      ? 'Kết nối thành công! Robot đã sẵn sàng hoạt động'
                      : 'Đang chờ tín hiệu từ robot...'}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {isConnected
                      ? 'Robot đã đồng bộ cấu hình và trực tuyến trên hệ thống.'
                      : 'Hệ thống sẽ tự động cập nhật ngay khi robot kết nối lần đầu.'}
                  </p>
                </div>
              </div>

              {isConnected ? (
                <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              ) : (
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Đóng
          </button>
          {isConnected && (
            <button
              type="button"
              onClick={() => onGoToAssignMap(robot.id)}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Gán bản đồ ngay
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

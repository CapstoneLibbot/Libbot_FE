import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock,
  Loader2,
  SkipForward,
  X,
  XCircle,
} from 'lucide-react'
import {
  operationsApi,
  type JobProgressResponse,
  type JobProgressStep,
  type SnapshotJob,
} from '../operationsApi'
import { signalRClient } from '@/features/maps/services/signalRClient'
import { reportApi } from '@/lib/reportApi'
import {
  JOB_STATUS_META,
  JOB_STEP_STATUS_META,
  STEP_TYPE_LABELS,
  formatViDateTime,
  getMetaLabel,
  isJobActiveStatus,
  isJobTerminalSuccess,
} from '@/shared/constants/libbotLabels'

interface JobProgressModalProps {
  job: SnapshotJob | null
  mapId: string
  onClose: () => void
  onCancelled: () => Promise<void>
}

function getStepTitle(step: JobProgressStep): string {
  const type = (step.stepType ?? '').toUpperCase()
  const action = String(step.input?.action ?? '').toUpperCase()
  if (action === 'ADVANCE_INVENTORY_SCOPE') return 'Chọn kệ kiểm kê tiếp theo'
  if (action === 'ADVANCE_PATROL_ENDPOINT') return 'Chọn điểm tuần tra tiếp theo'
  if (action === 'VERIFY_BOOK') return 'Đối chiếu sách trên kệ'
  if (type === 'END') {
    const res = String(step.input?.result_status ?? '').toUpperCase()
    if (res === 'SUCCEEDED' || res === 'COMPLETED') return 'Hoàn tất thành công'
    if (res === 'FAILED') return 'Kết thúc thất bại'
  }
  return STEP_TYPE_LABELS[type] ?? step.name ?? step.stepType
}

function getEventLabel(eventType: string): string {
  const t = (eventType ?? '').toUpperCase()
  if (t === 'STEP_STARTED') return 'Bắt đầu thực hiện'
  if (t === 'STEP_FAILED') return 'Gặp lỗi'
  if (t === 'STEP_COMPLETED') return 'Hoàn thành bước'
  const stepLabel = STEP_TYPE_LABELS[t]
  return stepLabel ? `Hoàn thành • ${stepLabel}` : t
}

function getIterationCount(events: JobProgressStep['events']): number {
  const started = events.filter((e) => e.eventType.toUpperCase() === 'STEP_STARTED').length
  if (started > 0) return started
  return events.length
}

function summarizeInput(step: JobProgressStep): string | null {
  const inp = step.input
  if (!inp) return null
  const target = inp.target as Record<string, unknown> | undefined
  if (target && typeof target === 'object' && 'x' in target && 'y' in target) {
    return `Tọa độ mục tiêu: (${Number(target.x).toFixed(2)}, ${Number(target.y).toFixed(2)})`
  }
  if (typeof inp.content === 'string') return `Phát loa: "${inp.content}"`
  const payload = inp.payload as Record<string, unknown> | undefined
  if (payload && Array.isArray(payload.shelves)) {
    return `Số kệ kiểm kê: ${payload.shelves.length} kệ`
  }
  if (payload && Array.isArray(payload.target_endpoints)) {
    return `Số điểm tuần tra: ${payload.target_endpoints.length} điểm`
  }
  return null
}

export function JobProgressModal({ job, onClose, onCancelled }: JobProgressModalProps) {
  const [progress, setProgress] = useState<JobProgressResponse | null>(null)
  const [expandedSeqs, setExpandedSeqs] = useState<Record<number, boolean>>({})
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const [cancelling, setCancelling] = useState(false)
  const [openingReport, setOpeningReport] = useState(false)
  const [error, setError] = useState('')

  const loadProgress = useCallback(async (jobId: string, initial: boolean) => {
    if (initial) setLoading(true)
    setError('')
    try {
      const data = await operationsApi.getJobProgress(jobId)
      setProgress(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tiến độ.')
    } finally {
      if (initial) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!job) {
      setProgress(null)
      setExpandedSeqs({})
      return
    }
    void loadProgress(job.id, true)
    if (!isJobActiveStatus(job.status)) return

    let refreshTimer: number | null = null
    const scheduleRefresh = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => void loadProgress(job.id, false), 250)
    }

    const offStep = signalRClient.subscribe<Record<string, unknown>>('JobStepChanged', (payload) => {
      if (payload?.jobId && String(payload.jobId) !== job.id) return
      scheduleRefresh()
    })
    const offStatus = signalRClient.subscribe<Record<string, unknown>>('JobStatusChanged', (payload) => {
      if (payload?.jobId && String(payload.jobId) !== job.id) return
      scheduleRefresh()
    })

    return () => {
      if (refreshTimer) window.clearTimeout(refreshTimer)
      offStep()
      offStatus()
    }
  }, [job?.id, job?.status, loadProgress])

  const effectiveStatus = progress?.status ?? job?.status ?? ''
  const isActive = isJobActiveStatus(effectiveStatus)
  const isCancelling = effectiveStatus.toUpperCase() === 'CANCELLING'
  const isCancelled = effectiveStatus.toUpperCase() === 'CANCELLED'
  const isSuccess = isJobTerminalSuccess(effectiveStatus)
  const workflowCodeUpper = (progress?.workflowCode ?? '').toUpperCase()
  const isInventoryReportJob = workflowCodeUpper === 'BOOKSHELF_INVENTORY'
  const isPatrolReportJob =
    workflowCodeUpper === 'LIBRARY_PATROL' || workflowCodeUpper === 'PATROL'
  const hasReport = isSuccess && (isInventoryReportJob || isPatrolReportJob)

  const visibleSteps = useMemo(() => {
    const steps = progress?.steps ?? []
    return steps.filter((step) => {
      const statusUpper = (step.status ?? '').toUpperCase()
      if (statusUpper === 'SKIPPED') return false
      if ((step.stepType ?? '').toUpperCase() === 'END' && isActive) {
        const res = String(step.input?.result_status ?? '').toUpperCase()
        return res !== 'FAILED'
      }
      return true
    })
  }, [progress?.steps, isActive])

  const groupedSteps = useMemo(() => {
    type StepGroup = { key: string; title?: string; kind?: 'shelf' | 'endpoint'; steps: JobProgressStep[] }
    const groups: StepGroup[] = []
    const byKey = new Map<string, StepGroup>()

    for (const step of visibleSteps) {
      const params = (step.input?.params as Record<string, unknown> | undefined) ?? step.input ?? {}
      const payload = (params.payload as Record<string, unknown> | undefined) ?? {}
      const shelfId = String(params.shelf_id ?? payload.shelf_id ?? '').trim()
      const endpointId = String(params.endpoint_id ?? payload.endpoint_id ?? '').trim()
      const shelfCode = String(params.shelf_code ?? '').trim()
      const endpointName = String(params.endpoint_name ?? '').trim()

      let groupKey = ''
      let groupTitle = ''
      let kind: 'shelf' | 'endpoint' | undefined

      if (shelfId) {
        groupKey = `shelf:${shelfId}`
        groupTitle = shelfCode ? `Kệ ${shelfCode}` : step.name?.replace(/^(Di chuyển tới kệ|Quét kệ|Đối soát kệ|Ghi nhận lỗi kệ)\s*/i, 'Kệ ') || 'Kệ sách'
        kind = 'shelf'
      } else if (endpointId && ((step.stepType ?? '').toUpperCase() === 'CAPTURE_IMAGE' || step.name?.includes('điểm'))) {
        groupKey = `ep:${endpointId}`
        const seqPrefix = params.sequence ? `#${params.sequence} ` : ''
        groupTitle = `Điểm ${seqPrefix}${endpointName || ''}`.trim()
        kind = 'endpoint'
      }

      if (groupKey) {
        let g = byKey.get(groupKey)
        if (!g) {
          g = { key: groupKey, title: groupTitle, kind, steps: [] }
          byKey.set(groupKey, g)
          groups.push(g)
        } else if (groupTitle && (!g.title || g.title === 'Kệ sách' || g.title === 'Điểm')) {
          g.title = groupTitle
        }
        g.steps.push(step)
      } else {
        groups.push({ key: `step:${step.id || step.sequence}`, steps: [step] })
      }
    }
    return groups
  }, [visibleSteps])

  if (!job) return null

  const statusMeta = getMetaLabel(JOB_STATUS_META, effectiveStatus)
  const currentSeq = progress?.currentStepSequence

  const toggleStep = (seq: number, currentlyExpanded: boolean) => {
    setExpandedSeqs((prev) => ({ ...prev, [seq]: !currentlyExpanded }))
  }

  const handleCancel = async (force = false) => {
    setCancelling(true)
    setError('')
    try {
      await operationsApi.cancelJob(job.id, force)
      await onCancelled()
      if (force || !isActive || effectiveStatus.toUpperCase() === 'PENDING') {
        onClose()
      } else {
        await loadProgress(job.id, false)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể hủy nhiệm vụ.')
    } finally {
      setCancelling(false)
    }
  }

  const handleOpenReport = async () => {
    if (!job || openingReport || !hasReport) return
    setOpeningReport(true)
    try {
      if (isInventoryReportJob) {
        const reportId = await reportApi.findInventoryReportIdByJobId(job.id)
        onClose()
        navigate(reportId ? `/reports/inventory/${reportId}` : '/reports?tab=inventory')
      } else if (isPatrolReportJob) {
        let reportId: string | null = null
        try {
          const detail = await reportApi.getPatrolReportByJobId(job.id)
          reportId = detail?.reportId ?? null
        } catch {
          reportId = await reportApi.findPatrolReportIdByJobId(job.id)
        }
        onClose()
        navigate(reportId ? `/reports/patrol/${reportId}` : '/reports?tab=patrol')
      }
    } catch {
      onClose()
      navigate(isInventoryReportJob ? '/reports?tab=inventory' : '/reports?tab=patrol')
    } finally {
      setOpeningReport(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-slate-900">
                {progress?.name ?? job.name}
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.toneClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {progress?.robotName ? `Robot: ${progress.robotName} • ` : ''}
              Tạo lúc: {formatViDateTime(progress?.createdAtUtc ?? job.createdAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* Hero Summary Banner */}
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              isSuccess
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : isCancelling
                  ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                  : isActive
                    ? 'border-sky-200 bg-sky-50/70 text-sky-900'
                    : isCancelled
                      ? 'border-slate-200 bg-slate-50 text-slate-700'
                      : 'border-rose-200 bg-rose-50/70 text-rose-900'
            }`}
          >
            {isCancelling ? (
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">
                  Đang gửi yêu cầu dừng robot. Nếu robot không phản hồi, bạn có thể buộc hủy ngay.
                </span>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancel(true)}
                  className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Buộc hủy ngay
                </button>
              </div>
            ) : isActive ? (
              <div className="flex items-center gap-2 font-medium">
                <CircleDot className="h-4 w-4 shrink-0 animate-pulse text-sky-600" />
                <span>
                  {currentSeq
                    ? `Đang ở Bước ${currentSeq}: ${
                        getStepTitle(
                          visibleSteps.find((s) => s.sequence === currentSeq) ?? {
                            id: '',
                            sequence: currentSeq,
                            name: '',
                            stepType: '',
                            status: 'RUNNING',
                            events: [],
                          },
                        )
                      }`
                    : visibleSteps.length > 0 &&
                        visibleSteps.every(
                          (s) => s.status === 'COMPLETED' || s.status === 'FAILED' || s.status === 'SKIPPED',
                        )
                      ? 'Đang hoàn tất ghi nhận kết quả...'
                      : 'Robot đang chuẩn bị thực hiện bước đầu tiên...'}
                </span>
              </div>
            ) : isSuccess ? (
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Nhiệm vụ đã hoàn thành toàn bộ các bước.</span>
              </div>
            ) : isCancelled ? (
              <div className="flex items-center gap-2 font-medium">
                <XCircle className="h-4 w-4 shrink-0 text-slate-500" />
                <span>{progress?.error || 'Nhiệm vụ đã được hủy.'}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 font-medium">
                <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{progress?.error || 'Nhiệm vụ đã dừng hoặc gặp lỗi.'}</span>
              </div>
            )}
          </div>

          {/* Step Accordions */}
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tải tiến độ từng bước...
            </div>
          ) : visibleSteps.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có dữ liệu từng bước.</p>
          ) : (
            <div className="space-y-3">
              {groupedSteps.map((group) => {
                const renderStepCard = (step: JobProgressStep) => {
                  const st = (step.status ?? 'PENDING').toUpperCase()
                  const isCurrent = st === 'RUNNING' || (isActive && currentSeq === step.sequence)
                  const isDone = st === 'COMPLETED'
                  const isFail = st === 'FAILED'
                  const isSkipped = st === 'SKIPPED'
                  const isExpanded = Boolean(expandedSeqs[step.sequence])
                  const stepMeta = getMetaLabel(JOB_STEP_STATUS_META, isCurrent ? 'RUNNING' : st)
                  const inputHint = summarizeInput(step)
                  const iterations = getIterationCount(step.events)

                  return (
                    <div
                      key={step.id || step.sequence}
                      className={`overflow-hidden rounded-xl border transition ${
                        isCurrent
                          ? 'border-sky-300 bg-sky-50/40'
                          : isFail
                            ? 'border-rose-200 bg-rose-50/30'
                            : isDone
                              ? 'border-emerald-200/70 bg-white'
                              : 'border-slate-200 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStep(step.sequence, isExpanded)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/60"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="shrink-0">
                            {isCurrent ? (
                              <CircleDot className="h-4 w-4 animate-pulse text-sky-600" />
                            ) : isDone ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : isFail ? (
                              <XCircle className="h-4 w-4 text-rose-600" />
                            ) : isSkipped ? (
                              <SkipForward className="h-4 w-4 text-slate-300" />
                            ) : (
                              <Clock className="h-4 w-4 text-slate-300" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              Bước {step.sequence} • {getStepTitle(step)}
                            </p>
                            {inputHint && (
                              <p className="truncate text-xs text-slate-500">{inputHint}</p>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {iterations > 1 && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {iterations} lượt
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${stepMeta.toneClass}`}
                          >
                            {stepMeta.label}
                          </span>
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="space-y-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
                          {step.error && (
                            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                              <span className="font-semibold">Lỗi: </span>
                              {step.error}
                            </div>
                          )}

                          {step.input && (
                            <div>
                              <p className="mb-1 font-semibold text-slate-600">Dữ liệu đầu vào (Input)</p>
                              <pre className="max-h-32 overflow-auto rounded-lg border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-700">
                                {JSON.stringify(step.input, null, 2)}
                              </pre>
                            </div>
                          )}

                          {step.latestOutput && (
                            <div>
                              <p className="mb-1 font-semibold text-slate-600">Kết quả gần nhất (Output)</p>
                              <pre className="max-h-32 overflow-auto rounded-lg border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-700">
                                {JSON.stringify(step.latestOutput, null, 2)}
                              </pre>
                            </div>
                          )}

                          <div>
                            <p className="mb-1 font-semibold text-slate-600">
                              Nhật ký thực thi ({step.events.length})
                            </p>
                            {step.events.length === 0 ? (
                              <p className="text-slate-400">Chưa có sự kiện ghi nhận cho bước này.</p>
                            ) : (
                              <div className="space-y-1.5">
                                {step.events.map((ev, i) => (
                                  <div
                                    key={ev.id || i}
                                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                                  >
                                    <span className="font-medium text-slate-700">
                                      {getEventLabel(ev.eventType)}
                                    </span>
                                    <span className="text-[11px] text-slate-400">
                                      {formatViDateTime(ev.eventTimeUtc)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                }

                if (!group.title) {
                  return renderStepCard(group.steps[0])
                }

                const anyRunning = group.steps.some(
                  (s) => (s.status ?? '').toUpperCase() === 'RUNNING' || (isActive && currentSeq === s.sequence),
                )
                const anyFailed = group.steps.some((s) => (s.status ?? '').toUpperCase() === 'FAILED')
                const allDone = group.steps.every((s) => (s.status ?? '').toUpperCase() === 'COMPLETED')
                const groupStatus = anyRunning ? 'RUNNING' : anyFailed ? 'FAILED' : allDone ? 'COMPLETED' : 'PENDING'
                const groupMeta = getMetaLabel(JOB_STEP_STATUS_META, groupStatus)

                return (
                  <div key={group.key} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        {group.title}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${groupMeta.toneClass}`}>
                        {groupMeta.label}
                      </span>
                    </div>
                    <div className="space-y-2">{group.steps.map(renderStepCard)}</div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3.5">
          <div>
            {hasReport && (
              <button
                type="button"
                disabled={openingReport}
                onClick={() => void handleOpenReport()}
                className="text-sm font-medium text-primary hover:underline disabled:opacity-60"
              >
                {openingReport ? 'Đang mở báo cáo...' : 'Xem báo cáo'}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isActive && (
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void handleCancel(isCancelling)}
                className="rounded-lg border border-rose-200 bg-white px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                {cancelling ? 'Đang xử lý...' : isCancelling ? 'Buộc hủy ngay' : 'Hủy nhiệm vụ'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

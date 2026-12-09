export const WorkflowStatus = {
  Draft: 1,
  Active: 2,
  Inactive: 3,
} as const

export type WorkflowStatus = (typeof WorkflowStatus)[keyof typeof WorkflowStatus]

export const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, string> = {
  [WorkflowStatus.Draft]: 'Bản nháp',
  [WorkflowStatus.Active]: 'Đang hoạt động',
  [WorkflowStatus.Inactive]: 'Ngừng hoạt động',
}

export const WorkflowType = {
  General: 'GENERAL',
  System: 'SYSTEM',
} as const

export type WorkflowType = (typeof WorkflowType)[keyof typeof WorkflowType]

export const WORKFLOW_TYPE_LABELS: Record<WorkflowType, string> = {
  [WorkflowType.General]: 'Tùy chỉnh',
  [WorkflowType.System]: 'Hệ thống',
}

export const SystemWorkflowCode = {
  SearchAndGuideToBook: 'SEARCH_AND_GUIDE_TO_BOOK',
  SearchAndGuideToFacility: 'SEARCH_AND_GUIDE_TO_FACILITY',
  BookshelfInventory: 'BOOKSHELF_INVENTORY',
  LibraryPatrol: 'LIBRARY_PATROL',
  RobotReturnAndCharging: 'ROBOT_RETURN_AND_CHARGING',
} as const

export type SystemWorkflowCode = (typeof SystemWorkflowCode)[keyof typeof SystemWorkflowCode]

export const SYSTEM_WORKFLOW_CODE_LABELS: Record<SystemWorkflowCode, string> = {
  [SystemWorkflowCode.SearchAndGuideToBook]: 'Tìm & dẫn tới sách',
  [SystemWorkflowCode.SearchAndGuideToFacility]: 'Tìm & dẫn tới khu vực',
  [SystemWorkflowCode.BookshelfInventory]: 'Kiểm kê kệ sách',
  [SystemWorkflowCode.LibraryPatrol]: 'Tuần tra thư viện',
  [SystemWorkflowCode.RobotReturnAndCharging]: 'Về trạm sạc',
}

export function getWorkflowTypeLabel(rawType: string, rawCode?: string | null): string {
  const normalizedType = rawType.trim().toUpperCase() as WorkflowType
  const typeLabel = WORKFLOW_TYPE_LABELS[normalizedType] ?? rawType
  if (rawCode?.trim()) {
    const normalizedCode = rawCode.trim().toUpperCase() as SystemWorkflowCode
    const codeLabel = SYSTEM_WORKFLOW_CODE_LABELS[normalizedCode]
    if (codeLabel) {
      return normalizedType === WorkflowType.System ? `${typeLabel} · ${codeLabel}` : codeLabel
    }
  }
  return typeLabel
}

export const WorkflowStepType = {
  Move: 'MOVE',
  Scan: 'SCAN',
  ProcessData: 'PROCESS_DATA',
  Evaluate: 'EVALUATE',
  Display: 'DISPLAY',
  Wait: 'WAIT',
  Notify: 'NOTIFY',
  OpenCamera: 'OPEN_CAMERA',
  CaptureImage: 'CAPTURE_IMAGE',
  End: 'END',
} as const

export type WorkflowStepType =
  (typeof WorkflowStepType)[keyof typeof WorkflowStepType]

export type WorkflowStepRecord = {
  id: number
  workflowTaskId: number
  name: string
  description: string
  sequenceNo: number
  stepType: WorkflowStepType
  createdAt: string
}

export type WorkflowTaskRecord = {
  id: number
  workflowId: number
  name: string
  description: string
  sequenceNo: number
  createdAt: string
  steps: WorkflowStepRecord[]
}

export type WorkflowRecord = {
  id: number
  name: string
  description: string
  status: WorkflowStatus
  createdAt: string
  tasks: WorkflowTaskRecord[]
}
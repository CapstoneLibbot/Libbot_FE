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
  SearchAndGuideToBook: 'SEARCH_AND_GUIDE_TO_BOOK',
  SearchAndGuideToFacility: 'SEARCH_AND_GUIDE_TO_FACILITY',
  BookshelfInventory: 'BOOKSHELF_INVENTORY',
  LibraryPatrol: 'LIBRARY_PATROL',
  RobotReturnAndCharging: 'ROBOT_RETURN_AND_CHARGING',
} as const

export type WorkflowType = (typeof WorkflowType)[keyof typeof WorkflowType]

export const WORKFLOW_TYPE_LABELS: Record<WorkflowType, string> = {
  [WorkflowType.General]: 'Tùy chỉnh',
  [WorkflowType.SearchAndGuideToBook]: 'Tìm & dẫn tới sách',
  [WorkflowType.SearchAndGuideToFacility]: 'Tìm & dẫn tới khu vực',
  [WorkflowType.BookshelfInventory]: 'Kiểm kê kệ sách',
  [WorkflowType.LibraryPatrol]: 'Tuần tra thư viện',
  [WorkflowType.RobotReturnAndCharging]: 'Về trạm sạc',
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
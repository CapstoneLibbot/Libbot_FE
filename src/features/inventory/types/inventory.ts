export type InventoryRobotId = string
export type InventoryScopeType = 'SHELF'
export type InventoryReportType = 'INVENTORY' | 'MISPLACED_BOOK_DETECTION'

export interface InventoryScanRequest {
  missionId: string
  robotId: InventoryRobotId
  barcode: string
  shelfCode?: string
}

export interface InventoryScanResult {
  barcode: string
  shelfCode: string | null
  shelfLevelId: string | null
  known: boolean
  misplaced: boolean
  expectedShelfCode: string | null
  robotId: InventoryRobotId
  scannedAt: string
}

export interface InventoryIssueRequest {
  missionId: string
  robotId: InventoryRobotId
  barcode: string
  issueType: 'MISPLACED'
  scannedAt: string
}

export interface InventoryReportRequest {
  missionId: string
  robotId: InventoryRobotId
  scopeType: InventoryScopeType
  reportType: InventoryReportType
}

export interface InventoryReportResult {
  reportId: string
  reportType: string
  robotId: InventoryRobotId
  totalBooksScanned: number
  totalMisplaced: number
  totalMissing: number
}

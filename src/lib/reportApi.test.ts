import { describe, expect, it } from 'vitest'

import { inventoryDetailResultStatus, type InventoryReportDetailItem } from './reportApi'

function createDetail(result: unknown): InventoryReportDetailItem {
  return {
    id: 'detail-1',
    bookItemId: 'book-item-1',
    qrCode: 'QR-1',
    expectedShelfLevelId: null,
    expectedShelf: null,
    expectedLevelNumber: null,
    detectedShelfLevelId: null,
    detectedShelf: null,
    detectedLevelNumber: null,
    status: 'Complete',
    result,
  }
}

describe('inventoryDetailResultStatus', () => {
  it('uses the nested result from legacy JSON before any outer status', () => {
    expect(inventoryDetailResultStatus(createDetail({
      result: 'MISPLACED',
      status: 'AVAILABLE',
    }))).toBe('MISPLACED')
  })

  it('parses JSON strings and accepts result values stored as plain strings', () => {
    expect(inventoryDetailResultStatus(createDetail('{"result":"MISPLACED"}'))).toBe('MISPLACED')
    expect(inventoryDetailResultStatus(createDetail('AVAILABLE'))).toBe('AVAILABLE')
  })
})

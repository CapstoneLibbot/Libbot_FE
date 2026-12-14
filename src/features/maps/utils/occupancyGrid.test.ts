import { describe, expect, it } from 'vitest'

import { occupancyGridToMapMetadata } from './occupancyGrid'

describe('occupancyGridToMapMetadata', () => {
  it('groups adjacent occupied cells into obstacle runs', () => {
    const result = occupancyGridToMapMetadata({
      timestamp: '2026-01-01T00:00:00Z',
      width: 4,
      height: 2,
      resolution: 0.5,
      originX: 1,
      originY: 2,
      originYaw: 0,
      data: [0, 70, 100, 0, -1, 0, 80, 0],
    })
    expect(result.imageWidth).toBe(4)
    expect(result.widthMeters).toBe(2)
    expect(result.obstacles).toHaveLength(2)
    expect(result.obstacles[0]).toMatchObject({ pixelX: 1, pixelWidth: 2 })
  })
})

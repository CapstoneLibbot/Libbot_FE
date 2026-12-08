const PROJECT_TIME_ZONE = 'Asia/Ho_Chi_Minh'

export type ProjectDateValue = string | number | Date | null | undefined

export function parseProjectDateTime(value: ProjectDateValue): Date | null {
  if (value === null || value === undefined || value === '') return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  const normalized = value.trim()
  if (!normalized) return null

  // Legacy SQL datetime2 timestamps have no offset, but represent UTC values.
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(normalized)
  const hasTime = /[T ]\d{2}:\d{2}/.test(normalized)
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)
  const isoValue = dateOnly
    ? `${normalized}T00:00:00Z`
    : hasTime && !hasTimezone
      ? `${normalized.replace(' ', 'T')}Z`
      : normalized
  const date = new Date(isoValue)

  return Number.isNaN(date.getTime()) ? null : date
}

export function formatProjectDateTime(
  value: ProjectDateValue,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const date = parseProjectDateTime(value)
  if (!date) return '—'

  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: PROJECT_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'medium',
    ...options,
  }).format(date)
}

export function formatProjectDate(
  value: ProjectDateValue,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const date = parseProjectDateTime(value)
  if (!date) return '—'

  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: PROJECT_TIME_ZONE,
    dateStyle: 'short',
    ...options,
  }).format(date)
}

export function formatProjectTime(
  value: ProjectDateValue,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const date = parseProjectDateTime(value)
  if (!date) return '—'

  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: PROJECT_TIME_ZONE,
    timeStyle: 'medium',
    ...options,
  }).format(date)
}

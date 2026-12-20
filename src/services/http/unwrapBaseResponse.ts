export function unwrapBaseResponse<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && ('success' in payload || 'Success' in payload)) {
    const record = payload as Record<string, unknown>
    const isSuccess = 'success' in record ? record.success : record.Success
    if (!isSuccess) {
      const msg =
        (typeof record.message === 'string' && record.message) ||
        (typeof record.Message === 'string' && record.Message) ||
        'Request failed'
      throw new Error(msg)
    }
    return ('data' in record ? record.data : record.Data) as T
  }
  return payload as T
}

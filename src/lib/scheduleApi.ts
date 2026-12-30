import { httpClient } from '@/services/http/client'

export type ScheduleType = 'ONCE' | 'DAILY' | 'WEEKLY'

export type SchedulePayloadData = {
  shelfIds?: string[]
  endpointIds?: string[]
  description?: string
  stepOverrides?: Array<{
    sequence: number
    endpointId?: string
    maxSpeed?: number
    durationSec?: number
    channel?: string
    content?: string
  }>
}

export type WorkflowSchedule = {
  id: string
  workflowId: string
  workflowName: string | null
  workflowType: string | null
  workflowCode: string | null
  robotId: string | null
  robotName: string | null
  mapId: string | null
  mapName: string | null
  createdBy: string | null
  name: string
  data: string | null
  scheduleType: ScheduleType | string
  scheduleTime: string
  startDate: string
  endDate: string | null
  daysOfWeek: string | null
  timeZoneId: string
  isActive: boolean
  lastRunAtUtc: string | null
  nextRunAtUtc: string | null
  lastJobId: string | null
  lastRunStatus: string | null
  lastRunError: string | null
  createdAtUtc: string
  updatedAtUtc: string | null
}

export type ScheduleWritePayload = {
  workflowId: string
  robotId: string
  mapId: string
  name: string
  scheduleType: ScheduleType
  scheduleTime: string
  startDate: string
  endDate?: string | null
  daysOfWeek?: string | null
  timeZoneId?: string
  isActive: boolean
  data?: string | null
}

export async function getSchedulesFromApi(params?: {
  workflowId?: string
  robotId?: string
  isActive?: boolean
}): Promise<WorkflowSchedule[]> {
  return httpClient.get<WorkflowSchedule[]>('/workflows/schedules', { params })
}

export async function getScheduleFromApi(id: string): Promise<WorkflowSchedule> {
  return httpClient.get<WorkflowSchedule>(`/workflows/schedules/${encodeURIComponent(id)}`)
}

export async function createScheduleInApi(payload: ScheduleWritePayload): Promise<WorkflowSchedule> {
  return httpClient.post<WorkflowSchedule>('/workflows/schedules', payload)
}

export async function updateScheduleInApi(
  id: string,
  payload: ScheduleWritePayload,
): Promise<WorkflowSchedule> {
  return httpClient.put<WorkflowSchedule>(`/workflows/schedules/${encodeURIComponent(id)}`, payload)
}

export async function toggleScheduleInApi(
  id: string,
  isActive?: boolean,
): Promise<WorkflowSchedule> {
  return httpClient.patch<WorkflowSchedule>(`/workflows/schedules/${encodeURIComponent(id)}/toggle`, {
    isActive,
  })
}

export async function runScheduleNowInApi(
  id: string,
): Promise<{ jobId: string | null; status: string }> {
  return httpClient.post<{ jobId: string | null; status: string }>(
    `/workflows/schedules/${encodeURIComponent(id)}/run-now`,
    {},
  )
}

export async function deleteScheduleInApi(id: string): Promise<void> {
  await httpClient.delete(`/workflows/schedules/${encodeURIComponent(id)}`)
}

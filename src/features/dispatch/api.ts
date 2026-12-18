import axios from 'axios'

import { apiClient } from '../maps/api/runtimeApi'
import type {
  CreateJobInput,
  DispatchWorkflow,
  Job,
  JobExecution,
} from './types'

function localizeApiMessage(message: string): string {
  if (message.toLowerCase().includes('the robot is already running another workflow')) {
    return 'Robot đang thực hiện một quy trình khác.'
  }
  return message
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data
    if (typeof data === 'string' && data.trim()) return localizeApiMessage(data)
    if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') {
      return localizeApiMessage(data.message)
    }
    if (data && typeof data === 'object' && 'detail' in data && typeof data.detail === 'string') {
      return localizeApiMessage(data.detail)
    }
  }
  return error instanceof Error ? localizeApiMessage(error.message) : fallback
}

export async function getDispatchWorkflows(): Promise<DispatchWorkflow[]> {
  return (await apiClient.get<DispatchWorkflow[]>('/workflows/dispatch')).data
}

export async function createJob(input: CreateJobInput): Promise<Job> {
  const { runtimeId, ...rest } = input
  const data = (await apiClient.post<Job>('/jobs', rest)).data
  return {
    ...data,
    runtimeId: data.runtimeId ?? runtimeId,
  }
}

export async function startJob(
  jobId: string,
  _runtimeId?: CreateJobInput['runtimeId'],
  armLeaseId?: string | null,
): Promise<void> {
  await apiClient.post(`/jobs/${encodeURIComponent(jobId)}/start`, {
    armLeaseId,
  })
}

export async function getJobExecution(jobId: string): Promise<JobExecution> {
  return (await apiClient.get<JobExecution>(`/jobs/${encodeURIComponent(jobId)}/execution`)).data
}

export async function cancelJob(jobId: string): Promise<{ status?: string } | undefined> {
  return (await apiClient.post<{ status?: string }>(`/jobs/${encodeURIComponent(jobId)}/cancel`)).data
}

export interface ResetStuckJobsResult {
  cancelledCount: number
  cancelledJobIds: string[]
  robotReset: Record<string, string>
}

export async function resetStuckJobs(): Promise<ResetStuckJobsResult> {
  return (await apiClient.post<ResetStuckJobsResult>('/jobs/reset')).data
}

export async function submitJobEvent(
  jobId: string,
  eventType: string,
  data: unknown,
): Promise<void> {
  await apiClient.post(`/jobs/${encodeURIComponent(jobId)}/execution/events`, {
    eventType,
    data,
  })
}

import axios from 'axios'

import { apiClient } from '../maps/api/runtimeApi'
import type {
  CreateJobInput,
  DispatchWorkflow,
  Job,
  JobExecution,
} from './types'

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data
    if (typeof data === 'string' && data.trim()) return data
    if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') return data.message
    if (data && typeof data === 'object' && 'detail' in data && typeof data.detail === 'string') return data.detail
  }
  return error instanceof Error ? error.message : fallback
}

export type JobListItem = {
  id: string
  workflowName?: string
  name?: string
  status: string
  priority: string
  runtimeId?: string | null
  createdAt?: string
  createdAtUtc?: string
}

export async function getJobs(page = 1, pageSize = 30): Promise<{ items: JobListItem[]; totalCount: number }> {
  return (await apiClient.get<{ items: JobListItem[]; totalCount: number }>('/jobs', { params: { page, pageSize } })).data
}

export async function getDispatchWorkflows(): Promise<DispatchWorkflow[]> {
  return (await apiClient.get<DispatchWorkflow[]>('/workflows/dispatch')).data
}

export async function createJob(input: CreateJobInput): Promise<Job> {
  return (await apiClient.post<Job>('/jobs', input)).data
}

export async function startJob(
  jobId: string,
  runtimeId: CreateJobInput['runtimeId'],
  armLeaseId?: string | null,
): Promise<void> {
  await apiClient.post(`/jobs/${encodeURIComponent(jobId)}/start`, {
    runtimeId,
    armLeaseId,
  })
}

export async function getJobExecution(jobId: string): Promise<JobExecution> {
  return (await apiClient.get<JobExecution>(`/jobs/${encodeURIComponent(jobId)}/execution`)).data
}

export async function cancelJob(jobId: string): Promise<{ status?: string } | undefined> {
  return (await apiClient.post<{ status?: string }>(`/jobs/${encodeURIComponent(jobId)}/cancel`)).data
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

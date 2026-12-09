import { apiClient } from '@/features/maps/api/runtimeApi'
import type { WorkflowStatus, WorkflowStepType, WorkflowType } from '@/types/workflow'

export type WorkflowStepWrite = {
  sequence: number
  id?: string
  type: WorkflowStepType
  name: string
  description?: string
  configuration: Record<string, unknown>
}

export type WorkflowTaskWrite = {
  sequence: number
  name: string
  description: string
  steps: WorkflowStepWrite[]
}

export type WorkflowWrite = {
  name: string
  description: string
  type: string
  isActive: boolean
  tasks: WorkflowTaskWrite[]
}

export type WorkflowStepRecord = {
  id: string
  sequence: number
  type: WorkflowStepType | string
  name: string
  description?: string | null
  configuration: Record<string, unknown> | null
}

export type WorkflowTaskRecord = {
  id: string
  sequence: number
  name: string
  description: string | null
  steps: WorkflowStepRecord[]
}

export type WorkflowRecord = {
  id: string
  name: string
  description: string | null
  type: string
  code?: string | null
  isActive: boolean
  tasks: WorkflowTaskRecord[]
}

export type WorkflowListItem = {
  id: string
  name: string
  description: string | null
  type: WorkflowType | string
  code?: string | null
  status: WorkflowStatus | 'Draft' | 'Active' | 'Inactive' | string
  isActive: boolean
  createdAt: string
}

export type WorkflowListPage = {
  items: WorkflowListItem[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export type WorkflowListQuery = {
  page?: number
  pageSize?: number
  search?: string
  status?: 'Draft' | 'Active' | 'Inactive'
}

export async function getWorkflowsPageFromApi(
  query: WorkflowListQuery = {},
): Promise<WorkflowListPage> {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 10,
  }
  if (query.search?.trim()) {
    params.search = query.search.trim()
  }
  if (query.status) {
    params.status = query.status
  }
  return (await apiClient.get<WorkflowListPage>('/workflows', { params })).data
}

export async function getWorkflowsFromApi(): Promise<WorkflowListItem[]> {
  return (await getWorkflowsPageFromApi({ page: 1, pageSize: 100 })).items
}

export type WorkflowTypeMetadata = {
  code: WorkflowType | string
  label: string
  isSystem: boolean
  isStructureLocked: boolean
  allowedStepTypes: string[]
}

export type SystemWorkflowMetadata = {
  code: string
  label: string
  allowedStepTypes: string[]
}

export type WorkflowMetadata = {
  workflowTypes: WorkflowTypeMetadata[]
  customAllowedStepTypes: string[]
  systemWorkflows?: SystemWorkflowMetadata[]
}

export async function getWorkflowMetadataFromApi(): Promise<WorkflowMetadata> {
  return (await apiClient.get<WorkflowMetadata>('/workflows/metadata')).data
}

export async function getWorkflowFromApi(id: string): Promise<WorkflowRecord> {
  return (await apiClient.get<WorkflowRecord>(`/workflows/${encodeURIComponent(id)}`)).data
}

export async function createWorkflowInApi(workflow: WorkflowWrite): Promise<WorkflowRecord> {
  return (await apiClient.post<WorkflowRecord>('/workflows', workflow)).data
}

export async function updateWorkflowInApi(id: string, workflow: WorkflowWrite): Promise<WorkflowRecord> {
  return (await apiClient.put<WorkflowRecord>(`/workflows/${encodeURIComponent(id)}`, workflow)).data
}

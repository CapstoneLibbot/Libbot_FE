import { apiClient } from '@/features/maps/api/runtimeApi'
import { WorkflowStatus, type WorkflowStepType, type WorkflowType } from '@/types/workflow'

export type WorkflowStepWrite = {
  sequence: number
  type: WorkflowStepType
  name: string
  description?: string
  configuration: Record<string, unknown>
}

export type WorkflowWrite = {
  name: string
  description: string
  type: string
  code: string
  status: WorkflowStatus
  steps: WorkflowStepWrite[]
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
  status?: WorkflowStatus
  createdAt?: string | null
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
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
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
  if (query.sortBy) {
    params.sortBy = query.sortBy
  }
  if (query.sortOrder) {
    params.sortOrder = query.sortOrder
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
  const response = await apiClient.get<WorkflowRecord | WorkflowApiRecord>(`/workflows/${encodeURIComponent(id)}`)
  return toWorkflowRecord(response.data)
}

export async function createWorkflowInApi(workflow: WorkflowWrite): Promise<WorkflowRecord> {
  const response = await apiClient.post<WorkflowRecord | WorkflowApiRecord>('/workflows', workflow)
  return toWorkflowRecord(response.data)
}

export async function updateWorkflowInApi(id: string, workflow: WorkflowWrite): Promise<WorkflowRecord> {
  const response = await apiClient.put<WorkflowRecord | WorkflowApiRecord>(
    `/workflows/${encodeURIComponent(id)}`,
    workflow,
  )
  return toWorkflowRecord(response.data)
}

type WorkflowApiRecord = Omit<WorkflowRecord, 'tasks' | 'isActive' | 'status'> & {
  status: WorkflowStatus | 'Draft' | 'Active' | 'Inactive' | string
  steps: WorkflowStepRecord[]
}

function toWorkflowRecord(record: WorkflowRecord | WorkflowApiRecord): WorkflowRecord {
  if ('tasks' in record) return record

  const { status, steps, ...workflow } = record
  const taskId = `workflow:${record.id}`
  const statusValue =
    status === 'Draft' ? WorkflowStatus.Draft
      : status === 'Active' ? WorkflowStatus.Active
        : status === 'Inactive' ? WorkflowStatus.Inactive
          : Number(status)
  const normalizedStatus = [WorkflowStatus.Draft, WorkflowStatus.Active, WorkflowStatus.Inactive]
    .includes(statusValue as WorkflowStatus)
    ? statusValue as WorkflowStatus
    : undefined
  return {
    ...workflow,
    status: normalizedStatus,
    isActive: normalizedStatus === WorkflowStatus.Active,
    tasks: [{
      id: taskId,
      sequence: 1,
      name: 'WORKFLOW_STEPS',
      description: '',
      steps,
    }],
  }
}

import type { WorkflowRecord, WorkflowStepRecord, WorkflowTaskRecord, WorkflowWrite } from '@/lib/workflowApi'

export type StepTransitions = {
  on_success?: string
  on_error?: string
  on_timeout?: string
  on_true?: string
  on_false?: string
}

export type WorkflowStudioNode = {
  key: string
  taskId: string
  taskSequence: number
  stepId: string
  stepSequence: number
  type: string
  name: string
  description: string
  configuration: Record<string, unknown>
  params: Record<string, unknown>
  hasNestedParams: boolean
  transitions: StepTransitions
  isFailureTerminal: boolean
  isSuccessTerminal: boolean
  col: number
  row: number
}

export type WorkflowStudioEdge = {
  id: string
  fromKey: string
  toKey: string
  kind: 'success' | 'error' | 'timeout' | 'branch'
  label: string
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readString(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key]
  return typeof val === 'string' && val.trim() ? val.trim() : undefined
}

export function extractStudioNodes(workflow: WorkflowRecord): {
  nodes: WorkflowStudioNode[]
  edges: WorkflowStudioEdge[]
} {
  const rawNodes: Omit<WorkflowStudioNode, 'col' | 'row'>[] = []

  const sortedTasks = workflow.tasks.slice().sort((a, b) => a.sequence - b.sequence)
  for (const task of sortedTasks) {
    const sortedSteps = task.steps.slice().sort((a, b) => a.sequence - b.sequence)
    for (const step of sortedSteps) {
      const config = asObject(step.configuration)
      const hasNestedParams = Boolean(config.params && typeof config.params === 'object' && !Array.isArray(config.params))
      const params = hasNestedParams ? asObject(config.params) : config
      const stepId = readString(config, 'id') ?? step.name ?? `S${rawNodes.length + 1}`
      const transitionsRaw = asObject(config.transitions ?? params.transitions)
      const transitions: StepTransitions = {
        on_success: readString(transitionsRaw, 'on_success'),
        on_error: readString(transitionsRaw, 'on_error'),
        on_timeout: readString(transitionsRaw, 'on_timeout'),
        on_true: readString(transitionsRaw, 'on_true'),
        on_false: readString(transitionsRaw, 'on_false'),
      }

      const normalizedType = step.type.trim().toUpperCase()
      const resultStatus = (readString(params, 'result_status') ?? readString(params, 'status') ?? '').toUpperCase()
      const isSuccessTerminal = normalizedType === 'END' && resultStatus !== 'FAILED' && resultStatus !== 'CANCELLED'
      const isFailureTerminal = normalizedType === 'END' && !isSuccessTerminal

      rawNodes.push({
        key: `${task.id}:${step.id}:${step.sequence}`,
        taskId: task.id,
        taskSequence: task.sequence,
        stepId,
        stepSequence: step.sequence,
        type: normalizedType,
        name: readString(config, 'name') ?? step.name ?? stepId,
        description: step.description ?? '',
        configuration: config,
        params,
        hasNestedParams,
        transitions,
        isFailureTerminal,
        isSuccessTerminal,
      })
    }
  }

  const byStepId = new Map<string, Omit<WorkflowStudioNode, 'col' | 'row'>>()
  for (const node of rawNodes) {
    byStepId.set(node.stepId, node)
  }

  // BFS-style layout: happy path flows vertically in col 0, failure/error targets branch to col 1
  const placed = new Map<string, { col: number; row: number }>()
  const primaryNodes = rawNodes.filter((n) => !n.isFailureTerminal)
  const failureNodes = rawNodes.filter((n) => n.isFailureTerminal)

  primaryNodes.forEach((node, index) => {
    placed.set(node.stepId, { col: 0, row: index })
  })

  failureNodes.forEach((node, index) => {
    const targetRow = Math.max(1, primaryNodes.length - 1 + index)
    placed.set(node.stepId, { col: 1, row: targetRow })
  })

  const nodes: WorkflowStudioNode[] = rawNodes.map((node) => {
    const pos = placed.get(node.stepId) ?? { col: 0, row: 0 }
    return { ...node, col: pos.col, row: pos.row }
  })

  const edges: WorkflowStudioEdge[] = []
  for (let i = 0; i < rawNodes.length; i += 1) {
    const node = rawNodes[i]
    const { on_success, on_error, on_timeout, on_true, on_false } = node.transitions
    if (on_success && byStepId.has(on_success)) {
      edges.push({
        id: `${node.key}->${on_success}:success`,
        fromKey: node.key,
        toKey: byStepId.get(on_success)!.key,
        kind: 'success',
        label: 'Thành công',
      })
    } else if (!on_success && !on_true && !on_false && node.type !== 'END' && i + 1 < primaryNodes.length) {
      const nextPrimary = primaryNodes[primaryNodes.findIndex((p) => p.key === node.key) + 1]
      if (nextPrimary) {
        edges.push({
          id: `${node.key}->${nextPrimary.stepId}:seq`,
          fromKey: node.key,
          toKey: nextPrimary.key,
          kind: 'success',
          label: 'Tiếp theo',
        })
      }
    }

    if (on_true && byStepId.has(on_true)) {
      edges.push({
        id: `${node.key}->${on_true}:true`,
        fromKey: node.key,
        toKey: byStepId.get(on_true)!.key,
        kind: 'success',
        label: 'Đúng',
      })
    }
    if (on_false && byStepId.has(on_false)) {
      edges.push({
        id: `${node.key}->${on_false}:false`,
        fromKey: node.key,
        toKey: byStepId.get(on_false)!.key,
        kind: 'branch',
        label: 'Sai',
      })
    }
    if (on_error && byStepId.has(on_error)) {
      edges.push({
        id: `${node.key}->${on_error}:error`,
        fromKey: node.key,
        toKey: byStepId.get(on_error)!.key,
        kind: 'error',
        label: 'Lỗi',
      })
    }
    if (on_timeout && byStepId.has(on_timeout) && on_timeout !== on_error) {
      edges.push({
        id: `${node.key}->${on_timeout}:timeout`,
        fromKey: node.key,
        toKey: byStepId.get(on_timeout)!.key,
        kind: 'timeout',
        label: 'Hết giờ',
      })
    }
  }

  return { nodes, edges }
}

export function applyStepUpdateToWorkflow(
  workflow: WorkflowRecord,
  targetNodeKey: string,
  updates: {
    name?: string
    description?: string
    paramsPatch?: Record<string, unknown>
  },
): WorkflowRecord {
  const nextTasks: WorkflowTaskRecord[] = workflow.tasks.map((task) => ({
    ...task,
    steps: task.steps.map((step: WorkflowStepRecord) => {
      const key = `${task.id}:${step.id}:${step.sequence}`
      if (key !== targetNodeKey) return step

      const config = { ...asObject(step.configuration) }
      const nextName = updates.name !== undefined ? updates.name : step.name
      const nextDescription = updates.description !== undefined ? updates.description : step.description
      config.name = nextName

      if (updates.paramsPatch) {
        if (config.params && typeof config.params === 'object' && !Array.isArray(config.params)) {
          config.params = { ...asObject(config.params), ...updates.paramsPatch }
        } else {
          Object.assign(config, updates.paramsPatch)
        }
      }

      return {
        ...step,
        name: nextName,
        description: nextDescription,
        configuration: config,
      }
    }),
  }))

  return {
    ...workflow,
    tasks: nextTasks,
  }
}

export function toWorkflowWritePayload(workflow: WorkflowRecord): WorkflowWrite {
  return {
    name: workflow.name,
    description: workflow.description ?? '',
    type: workflow.type,
    isActive: workflow.isActive,
    tasks: workflow.tasks
      .slice()
      .sort((a, b) => a.sequence - b.sequence)
      .map((task) => ({
        sequence: task.sequence,
        name: task.name,
        description: task.description ?? '',
        steps: task.steps
          .slice()
          .sort((a, b) => a.sequence - b.sequence)
          .map((step) => ({
            sequence: step.sequence,
            id: typeof step.configuration?.id === 'string' ? step.configuration.id : undefined,
            type: step.type as WorkflowWrite['tasks'][number]['steps'][number]['type'],
            name: step.name,
            description: step.description ?? undefined,
            configuration: asObject(step.configuration),
          })),
      })),
  }
}

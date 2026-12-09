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

function nextStepId(existingIds: Set<string>): string {
  let index = 1
  while (existingIds.has(`S${index}`)) {
    index += 1
  }
  return `S${index}`
}

function defaultStepTitle(stepType: string): string {
  switch (stepType) {
    case 'MOVE':
      return 'Di chuyển tới điểm'
    case 'WAIT':
      return 'Chờ theo thời gian'
    case 'NOTIFY':
      return 'Phát thông báo'
    case 'CAPTURE_IMAGE':
      return 'Chụp ảnh'
    case 'END':
      return 'Kết thúc quy trình'
    default:
      return stepType
  }
}

function defaultStepParams(stepType: string): Record<string, unknown> {
  switch (stepType) {
    case 'MOVE':
      return {
        target: { x: 0, y: 0, theta: 0 },
        speed_mode: 'NORMAL',
        obstacle_policy: 'WAIT_RESUME',
        timeout_sec: 180,
      }
    case 'WAIT':
      return {
        wait_for: 'DURATION',
        seconds: 3,
        timeout_sec: 3,
      }
    case 'NOTIFY':
      return {
        channel: 'SPEAKER_TTS',
        content: 'Thông báo từ LiBot.',
      }
    case 'CAPTURE_IMAGE':
      return {}
    case 'END':
      return { result_status: 'SUCCEEDED', message: 'Hoàn thành quy trình.' }
    default:
      return {}
  }
}

function relinkSequentialTransitions(steps: WorkflowStepRecord[]): WorkflowStepRecord[] {
  return steps.map((step, index) => {
    const config = { ...asObject(step.configuration) }
    const nextStep = steps[index + 1]
    const nextId = nextStep
      ? (readString(asObject(nextStep.configuration), 'id') ?? nextStep.name)
      : undefined
    const normalizedType = step.type.trim().toUpperCase()
    const currentTransitions = asObject(config.transitions)

    if (normalizedType === 'END') {
      config.transitions = {}
    } else if (nextId) {
      config.transitions = {
        ...currentTransitions,
        on_success: nextId,
      }
    } else {
      const rest = { ...currentTransitions }
      delete rest.on_success
      config.transitions = rest
    }

    return {
      ...step,
      sequence: index + 1,
      configuration: config,
    }
  })
}

function createLocalUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function createEmptyGeneralWorkflow(): WorkflowRecord {
  const taskId = createLocalUuid()
  const s1Id = createLocalUuid()
  const s2Id = createLocalUuid()
  return {
    id: 'new',
    name: '',
    description: '',
    type: 'GENERAL',
    isActive: true,
    tasks: [
      {
        id: taskId,
        sequence: 1,
        name: 'CUSTOM_FLOW',
        description: 'Luồng tùy chỉnh',
        steps: [
          {
            id: s1Id,
            sequence: 1,
            type: 'MOVE',
            name: 'Di chuyển tới điểm',
            description: null,
            configuration: {
              id: 'S1',
              type: 'MOVE',
              name: 'Di chuyển tới điểm',
              params: defaultStepParams('MOVE'),
              output_mapping: {},
              transitions: { on_success: 'S2' },
              policy: {},
            },
          },
          {
            id: s2Id,
            sequence: 2,
            type: 'END',
            name: 'Kết thúc quy trình',
            description: null,
            configuration: {
              id: 'S2',
              type: 'END',
              name: 'Kết thúc quy trình',
              params: defaultStepParams('END'),
              output_mapping: {},
              transitions: {},
              policy: {},
            },
          },
        ],
      },
    ],
  }
}

export function addStepToWorkflow(
  workflow: WorkflowRecord,
  rawStepType: string,
  insertIndex?: number,
): { workflow: WorkflowRecord; newNodeKey: string } {
  const stepType = rawStepType.trim().toUpperCase()
  const primaryTask = workflow.tasks[0] ?? {
    id: createLocalUuid(),
    sequence: 1,
    name: 'CUSTOM_FLOW',
    description: '',
    steps: [],
  }
  const existingSteps = primaryTask.steps.slice().sort((a, b) => a.sequence - b.sequence)
  const existingIds = new Set(
    existingSteps.map((s) => readString(asObject(s.configuration), 'id') ?? s.name),
  )
  const stepId = nextStepId(existingIds)
  const stepTitle = defaultStepTitle(stepType)
  const newStepUid = createLocalUuid()

  const newStep: WorkflowStepRecord = {
    id: newStepUid,
    sequence: existingSteps.length + 1,
    type: stepType,
    name: stepTitle,
    description: null,
    configuration: {
      id: stepId,
      type: stepType,
      name: stepTitle,
      params: defaultStepParams(stepType),
      output_mapping: {},
      transitions: {},
      policy: {},
    },
  }

  const nextSteps = existingSteps.slice()
  const targetIdx =
    insertIndex !== undefined && insertIndex >= 0 && insertIndex <= nextSteps.length
      ? insertIndex
      : Math.max(0, nextSteps.length - (nextSteps[nextSteps.length - 1]?.type === 'END' ? 1 : 0))
  nextSteps.splice(targetIdx, 0, newStep)

  const relinked = relinkSequentialTransitions(nextSteps)
  const updatedTask: WorkflowTaskRecord = { ...primaryTask, steps: relinked }
  const updatedTasks =
    workflow.tasks.length > 0
      ? [updatedTask, ...workflow.tasks.slice(1)]
      : [updatedTask]

  const inserted = relinked[targetIdx]
  return {
    workflow: { ...workflow, tasks: updatedTasks },
    newNodeKey: `${updatedTask.id}:${inserted.id}:${inserted.sequence}`,
  }
}

export function removeStepFromWorkflow(
  workflow: WorkflowRecord,
  targetNodeKey: string,
): WorkflowRecord {
  const nextTasks = workflow.tasks.map((task) => {
    const filtered = task.steps
      .slice()
      .sort((a, b) => a.sequence - b.sequence)
      .filter((step) => `${task.id}:${step.id}:${step.sequence}` !== targetNodeKey)
    return {
      ...task,
      steps: relinkSequentialTransitions(filtered),
    }
  })
  return { ...workflow, tasks: nextTasks }
}

export function moveStepInWorkflow(
  workflow: WorkflowRecord,
  targetNodeKey: string,
  toIndexOrDirection: number | 'up' | 'down',
): { workflow: WorkflowRecord; nextSelectedKey: string } {
  let nextSelectedKey = targetNodeKey
  const nextTasks = workflow.tasks.map((task) => {
    const ordered = task.steps.slice().sort((a, b) => a.sequence - b.sequence)
    const fromIdx = ordered.findIndex(
      (step) => `${task.id}:${step.id}:${step.sequence}` === targetNodeKey,
    )
    if (fromIdx === -1) return task

    const rawToIdx =
      toIndexOrDirection === 'up'
        ? fromIdx - 1
        : toIndexOrDirection === 'down'
          ? fromIdx + 1
          : toIndexOrDirection
    const toIdx = Math.max(0, Math.min(ordered.length - 1, rawToIdx))
    if (toIdx === fromIdx) return task

    const [moved] = ordered.splice(fromIdx, 1)
    ordered.splice(toIdx, 0, moved)
    const relinked = relinkSequentialTransitions(ordered)
    const movedAfter = relinked[toIdx]
    nextSelectedKey = `${task.id}:${movedAfter.id}:${movedAfter.sequence}`
    return { ...task, steps: relinked }
  })

  return { workflow: { ...workflow, tasks: nextTasks }, nextSelectedKey }
}

export function updateStepTransitionsInWorkflow(
  workflow: WorkflowRecord,
  targetNodeKey: string,
  transitionsPatch: Partial<StepTransitions>,
): WorkflowRecord {
  const nextTasks = workflow.tasks.map((task) => ({
    ...task,
    steps: task.steps.map((step) => {
      if (`${task.id}:${step.id}:${step.sequence}` !== targetNodeKey) return step
      const config = { ...asObject(step.configuration) }
      const nextTransitions: Record<string, unknown> = { ...asObject(config.transitions), ...transitionsPatch }
      for (const [k, v] of Object.entries(nextTransitions)) {
        if (!v) delete nextTransitions[k]
      }
      config.transitions = nextTransitions
      return { ...step, configuration: config }
    }),
  }))
  return { ...workflow, tasks: nextTasks }
}


import type { WorkflowRecord, WorkflowStepRecord, WorkflowTaskRecord, WorkflowWrite } from '@/lib/workflowApi'
import { WorkflowStatus } from '@/types/workflow'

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

function requireRecord(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path} phải là một object JSON.`)
  }
  return value as Record<string, unknown>
}

function requireString(value: unknown, path: string): string {
  if (typeof value !== 'string') throw new Error(`${path} phải là chuỗi.`)
  return value
}

function requireSequence(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error(`${path} phải là số nguyên dương.`)
  }
  return value
}

function readString(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key]
  return typeof val === 'string' && val.trim() ? val.trim() : undefined
}

function readSequence(value: unknown, fallback: number): number {
  const sequence = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(sequence) && sequence > 0 ? sequence : fallback
}

function transitionSequence(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return String(value)
  }
  if (typeof value !== 'string' || !value.trim()) return undefined
  const text = value.trim()
  return text.match(/^S(\d+)$/i)?.[1] ?? text
}

function remapTransitionValues(
  value: unknown,
  sequenceMap: Map<string, number>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(asObject(value)).map(([name, target]) => {
      const targetSequence = transitionSequence(target)
      return [
        name,
        targetSequence && sequenceMap.has(targetSequence)
          ? String(sequenceMap.get(targetSequence))
          : targetSequence ?? target,
      ]
    }),
  )
}

function serializeTransitionValues(value: unknown): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(asObject(value)).map(([name, target]) => {
      const targetSequence = transitionSequence(target)
      return [
        name,
        // The robot workflow executor uses string step references. Keeping the
        // sequence reference as a string also matches the persisted system
        // workflow format (for example, "on_success": "2").
        targetSequence ?? target,
      ]
    }),
  )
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
      const stepSequence = readSequence(config.sequence, step.sequence)
      const stepId = String(stepSequence)
      const transitionsRaw = asObject(config.transitions ?? params.transitions)
      const transitions: StepTransitions = {
        on_success: transitionSequence(transitionsRaw.on_success),
        on_error: transitionSequence(transitionsRaw.on_error),
        on_timeout: transitionSequence(transitionsRaw.on_timeout),
        on_true: transitionSequence(transitionsRaw.on_true),
        on_false: transitionSequence(transitionsRaw.on_false),
      }

      const normalizedType = step.type.trim().toUpperCase()
      const resultStatus = (readString(params, 'result_status') ?? readString(params, 'status') ?? '').toUpperCase()
      const isSuccessTerminal = normalizedType === 'END' && resultStatus !== 'FAILED' && resultStatus !== 'CANCELLED'
      const isFailureTerminal = normalizedType === 'END' && !isSuccessTerminal

      rawNodes.push({
        key: `${task.id}:${step.id}`,
        taskId: task.id,
        taskSequence: task.sequence,
        stepId,
        stepSequence,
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
    const configId = readString(node.configuration, 'id')
    if (configId) {
      const legacySequence = transitionSequence(configId)
      if (legacySequence) byStepId.set(legacySequence, node)
      byStepId.set(configId, node)
    }
    byStepId.set(node.name, node)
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
      const key = `${task.id}:${step.id}`
      if (key !== targetNodeKey) return step

      const config = { ...asObject(step.configuration) }
      const nextName = updates.name !== undefined ? updates.name : step.name
      const nextDescription = updates.description !== undefined ? updates.description : step.description
      if (updates.name !== undefined && 'name' in config) config.name = nextName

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

export function applyStepDetailUpdateToWorkflow(
  workflow: WorkflowRecord,
  targetNodeKey: string,
  updates: {
    name?: string
    description?: string
    paramsPatch?: Record<string, unknown>
  },
): WorkflowRecord {
  const nextTasks = workflow.tasks.map((task) => ({
    ...task,
    steps: task.steps.map((step) => {
      if (`${task.id}:${step.id}` !== targetNodeKey) return step

      const configuration = { ...asObject(step.configuration) }
      const paramsAreNested =
        configuration.params && typeof configuration.params === 'object' && !Array.isArray(configuration.params)
      const params = paramsAreNested ? { ...asObject(configuration.params) } : configuration
      const allowedParam =
        step.type.trim().toUpperCase() === 'MOVE'
          ? 'max_speed'
          : step.type.trim().toUpperCase() === 'WAIT'
            ? 'time'
            : step.type.trim().toUpperCase() === 'NOTIFY'
              ? 'content'
              : undefined

      if (allowedParam && updates.paramsPatch && allowedParam in updates.paramsPatch) {
        const nextVal = updates.paramsPatch[allowedParam]
        if (nextVal === undefined || nextVal === null || nextVal === '') {
          delete params[allowedParam]
        } else {
          params[allowedParam] = nextVal
        }
      }

      if (paramsAreNested) configuration.params = params
      if (step.type.trim().toUpperCase() === 'MOVE') {
        delete params.speed_mode
        delete params.obstacle_policy
        delete configuration.speed_mode
        delete configuration.obstacle_policy
      }
      if (step.type.trim().toUpperCase() === 'WAIT' && allowedParam === 'time') {
        delete params.wait_for
        delete params.seconds
        delete params.timeout_sec
        delete configuration.wait_for
        delete configuration.seconds
        delete configuration.timeout_sec
      }
      if (updates.name !== undefined && 'name' in configuration) configuration.name = updates.name

      return {
        ...step,
        name: updates.name ?? step.name,
        description: updates.description ?? step.description,
        configuration,
      }
    }),
  }))

  return { ...workflow, tasks: nextTasks }
}

export function updateStepDetailSequenceInWorkflow(
  workflow: WorkflowRecord,
  targetNodeKey: string,
  sequence: number,
): WorkflowRecord {
  if (!Number.isInteger(sequence) || sequence < 1) return workflow
  const targetNode = extractStudioNodes(workflow).nodes.find((node) => node.key === targetNodeKey)
  if (!targetNode || targetNode.stepSequence === sequence) return workflow

  const swapNode = extractStudioNodes(workflow).nodes.find(
    (node) => node.taskId === targetNode.taskId && node.stepSequence === sequence,
  )
  if (!swapNode) return workflow

  return {
    ...workflow,
    tasks: workflow.tasks.map((task) => ({
      ...task,
      steps: task.steps.map((step) => {
        const key = `${task.id}:${step.id}`
        const nextSequence =
          key === targetNodeKey
            ? sequence
            : key === swapNode.key
              ? targetNode.stepSequence
              : step.sequence
        if (nextSequence === step.sequence) return step

        return {
          ...step,
          sequence: nextSequence,
          configuration: { ...asObject(step.configuration), sequence: nextSequence },
        }
      }),
    })),
  }
}

export function updateStepNumberInWorkflow(
  workflow: WorkflowRecord,
  targetNodeKey: string,
  stepNumber: number,
): WorkflowRecord {
  if (!Number.isInteger(stepNumber) || stepNumber < 1) return workflow

  const nodes = extractStudioNodes(workflow).nodes
  const targetNode = nodes.find((node) => node.key === targetNodeKey)
  if (!targetNode) return workflow

  const swapNode = nodes.find(
    (node) => node.taskId === targetNode.taskId && node.stepSequence === stepNumber,
  )
  if (!swapNode || stepNumber === targetNode.stepSequence) return workflow

  const sequenceMap = new Map<string, number>([
    [String(targetNode.stepSequence), stepNumber],
    [String(stepNumber), targetNode.stepSequence],
  ])

  const updatedTasks = workflow.tasks.map((task) => ({
    ...task,
    steps: task.steps.map((step) => {
      const key = `${task.id}:${step.id}`
      const config = { ...asObject(step.configuration) }
      const isTarget = key === targetNodeKey
      const isSwapNode = key === swapNode.key
      if (task.id !== targetNode.taskId) return step

      const nextSequence = isTarget
        ? stepNumber
        : isSwapNode
          ? targetNode.stepSequence
          : step.sequence
      config.sequence = nextSequence
      delete config.id
      if (config.transitions) {
        config.transitions = remapTransitionValues(config.transitions, sequenceMap)
      }
      if (config.params && typeof config.params === 'object' && !Array.isArray(config.params)) {
        const params = { ...asObject(config.params) }
        if (params.transitions) {
          params.transitions = remapTransitionValues(params.transitions, sequenceMap)
        }
        config.params = params
      }

      return {
        ...step,
        sequence: nextSequence,
        configuration: config,
      }
    }),
  }))

  return {
    ...workflow,
    tasks: updatedTasks.map((task) => {
      if (task.id !== targetNode.taskId) return task
      const orderedSteps = task.steps.slice().sort((a, b) => a.sequence - b.sequence)
      return {
        ...task,
        steps: orderedSteps.map((step, index) => {
          const config = { ...asObject(step.configuration) }
          const nextStep = orderedSteps[index + 1]
          const transitions = { ...asObject(config.transitions) }
          if (step.type.trim().toUpperCase() === 'END' || !nextStep) {
            delete transitions.on_success
          } else {
            transitions.on_success = String(nextStep.sequence)
          }
          config.transitions = transitions

          if (config.params && typeof config.params === 'object' && !Array.isArray(config.params)) {
            const params = { ...asObject(config.params) }
            if (params.transitions) {
              const nestedTransitions = { ...asObject(params.transitions) }
              if (step.type.trim().toUpperCase() === 'END' || !nextStep) {
                delete nestedTransitions.on_success
              } else {
                nestedTransitions.on_success = String(nextStep.sequence)
              }
              params.transitions = nestedTransitions
            }
            config.params = params
          }

          return { ...step, configuration: config }
        }),
      }
    }),
  }
}

export function toWorkflowWritePayload(
  workflow: WorkflowRecord,
  options: { preserveStepConfiguration?: boolean } = {},
): WorkflowWrite {
  const steps = workflow.tasks
    .flatMap((task) => task.steps)
    .slice()
    .sort((a, b) => a.sequence - b.sequence)
    .map((step) => {
      const configuration: Record<string, unknown> = {
        ...asObject(step.configuration),
        sequence: String(step.sequence),
      }
      if (configuration.transitions) {
        configuration.transitions = serializeTransitionValues(configuration.transitions)
      }
      if (configuration.params && typeof configuration.params === 'object' && !Array.isArray(configuration.params)) {
        const params = { ...asObject(configuration.params) }
        if (params.transitions) params.transitions = serializeTransitionValues(params.transitions)
        configuration.params = params
      }
      if (!options.preserveStepConfiguration) {
        delete configuration.id
        if (configuration.params && typeof configuration.params === 'object' && !Array.isArray(configuration.params)) {
          const params = { ...asObject(configuration.params) }
          if (step.type.trim().toUpperCase() === 'WAIT') {
            params.time =
              typeof params.time === 'number'
                ? params.time
                : typeof params.seconds === 'number'
                  ? params.seconds
                  : 3
            delete params.wait_for
            delete params.seconds
            delete params.timeout_sec
          }
          if (step.type.trim().toUpperCase() === 'NOTIFY') {
            params.channel = 'SPEAKER_TTS'
            delete params.message_type
          }
          configuration.params = params
          if (step.type.trim().toUpperCase() === 'WAIT') {
            delete configuration.wait_for
            delete configuration.seconds
            delete configuration.timeout_sec
          }
        } else if (step.type.trim().toUpperCase() === 'WAIT') {
          configuration.time =
            typeof configuration.time === 'number'
              ? configuration.time
              : typeof configuration.seconds === 'number'
                ? configuration.seconds
                : 3
          delete configuration.wait_for
          delete configuration.seconds
          delete configuration.timeout_sec
        } else if (step.type.trim().toUpperCase() === 'NOTIFY') {
          configuration.channel = 'SPEAKER_TTS'
          delete configuration.message_type
        }
      }

      return {
        sequence: step.sequence,
        type: step.type as WorkflowWrite['steps'][number]['type'],
        name: step.name,
        description: step.description ?? undefined,
        configuration,
      }
    })

  return {
    name: workflow.name,
    description: workflow.description ?? '',
    type: workflow.type,
    code: workflow.code ?? '',
    status:
      workflow.status === WorkflowStatus.Inactive
        ? WorkflowStatus.Inactive
        : workflow.isActive
          ? WorkflowStatus.Active
          : WorkflowStatus.Draft,
    steps,
  }
}

export function parseWorkflowDefinition(
  json: string,
  currentWorkflow: WorkflowRecord,
): WorkflowRecord {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch (cause) {
    const detail = cause instanceof Error ? ` ${cause.message}` : ''
    throw new Error(`JSON không hợp lệ.${detail}`)
  }

  const definition = requireRecord(parsed, 'Quy trình')
  const name = requireString(definition.name, 'name')
  const description = requireString(definition.description, 'description')
  const type = requireString(definition.type, 'type')
  if (
    typeof definition.status !== 'string' ||
    !Object.values(WorkflowStatus).includes(definition.status as WorkflowStatus)
  ) {
    throw new Error('status phải là "Draft", "Active" hoặc "Inactive".')
  }
  if (!Array.isArray(definition.steps) || definition.steps.length === 0) {
    throw new Error('steps phải là một mảng có ít nhất một bước.')
  }

  let endStepCount = 0
  const stepSequences = new Set<number>()
  const existingTask = currentWorkflow.tasks[0]
  const existingSteps = currentWorkflow.tasks
    .flatMap((task) => task.steps)
    .slice()
    .sort((a, b) => a.sequence - b.sequence)
  const steps: WorkflowStepRecord[] = definition.steps.map((stepValue, stepIndex) => {
    const stepPath = `steps[${stepIndex}]`
    const step = requireRecord(stepValue, stepPath)
    const sequence = requireSequence(step.sequence, `${stepPath}.sequence`)
    if (stepSequences.has(sequence)) {
      throw new Error(`Số thứ tự bước ${sequence} bị trùng.`)
    }
    stepSequences.add(sequence)

    const stepType = requireString(step.type, `${stepPath}.type`)
    if (!stepType.trim()) throw new Error(`${stepPath}.type không được để trống.`)
    if (stepType.trim().toUpperCase() === 'END') endStepCount += 1
    const stepName = requireString(step.name, `${stepPath}.name`)
    if (step.description !== undefined && step.description !== null && typeof step.description !== 'string') {
      throw new Error(`${stepPath}.description phải là chuỗi hoặc null.`)
    }

    const configuration: Record<string, unknown> = {
      ...requireRecord(step.configuration, `${stepPath}.configuration`),
      sequence: String(sequence),
    }

    return {
      id: existingSteps[stepIndex]?.id ?? createLocalUuid(),
      sequence,
      type: stepType,
      name: stepName,
      description: typeof step.description === 'string' ? step.description : null,
      configuration,
    }
  })

  if (endStepCount === 0) {
    throw new Error('Quy trình phải giữ lại ít nhất một bước Kết thúc (END).')
  }

  return {
    ...currentWorkflow,
    name,
    description,
    type,
    code: definition.code === undefined ? currentWorkflow.code : requireString(definition.code, 'code'),
    isActive: definition.status === WorkflowStatus.Active,
    status: definition.status as WorkflowStatus,
    tasks: [{
      id: existingTask?.id ?? createLocalUuid(),
      sequence: 1,
      name: existingTask?.name ?? 'WORKFLOW_STEPS',
      description: existingTask?.description ?? '',
      steps,
    }],
  }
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
        target_mode: 'RUNTIME',
        target: null,
        max_speed: 0.35,
      }
    case 'WAIT':
      return {
        duration_sec: 5,
      }
    case 'NOTIFY':
      return {
        channel: 'SPEAKER_TTS',
        content: 'Thông báo từ LiBot.',
      }
    case 'CAPTURE_IMAGE':
      return {}
    case 'END':
      return { result_status: 'SUCCEEDED', message: 'Hoàn thành nhiệm vụ.' }
    default:
      return {}
  }
}

function relinkSequentialTransitions(steps: WorkflowStepRecord[]): WorkflowStepRecord[] {
  const sequenceMap = new Map<string, number>()
  for (const [index, step] of steps.entries()) {
    const config = asObject(step.configuration)
    const nextSequence = index + 1
    sequenceMap.set(String(readSequence(config.sequence, step.sequence)), nextSequence)
    sequenceMap.set(String(step.sequence), nextSequence)
    const configId = readString(config, 'id')
    if (configId) {
      sequenceMap.set(configId, nextSequence)
      const legacySequence = transitionSequence(configId)
      if (legacySequence) sequenceMap.set(legacySequence, nextSequence)
    }
    sequenceMap.set(step.name, nextSequence)
  }

  return steps.map((step, index) => {
    const config = { ...asObject(step.configuration) }
    const nextStep = steps[index + 1]
    const normalizedType = step.type.trim().toUpperCase()
    const currentTransitions = remapTransitionValues(config.transitions, sequenceMap)

    if (normalizedType === 'END') {
      config.transitions = {}
    } else if (nextStep) {
      config.transitions = {
        ...currentTransitions,
        on_success: String(index + 2),
      }
    } else {
      const rest = { ...currentTransitions }
      delete rest.on_success
      config.transitions = rest
    }
    if (config.params && typeof config.params === 'object' && !Array.isArray(config.params)) {
      const params = { ...asObject(config.params) }
      if (params.transitions) params.transitions = remapTransitionValues(params.transitions, sequenceMap)
      config.params = params
    }
    config.sequence = index + 1
    delete config.id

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
              sequence: 1,
              type: 'MOVE',
              params: defaultStepParams('MOVE'),
              output_mapping: {},
              transitions: { on_success: '2' },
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
              sequence: 2,
              type: 'END',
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
  const stepTitle = defaultStepTitle(stepType)
  const newStepUid = createLocalUuid()

  const newStep: WorkflowStepRecord = {
    id: newStepUid,
    sequence: existingSteps.length + 1,
    type: stepType,
    name: stepTitle,
    description: null,
    configuration: {
      sequence: existingSteps.length + 1,
      type: stepType,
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
    newNodeKey: `${updatedTask.id}:${inserted.id}`,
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
      .filter((step) => `${task.id}:${step.id}` !== targetNodeKey)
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
      (step) => `${task.id}:${step.id}` === targetNodeKey,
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
    nextSelectedKey = `${task.id}:${movedAfter.id}`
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
      if (`${task.id}:${step.id}` !== targetNodeKey) return step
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


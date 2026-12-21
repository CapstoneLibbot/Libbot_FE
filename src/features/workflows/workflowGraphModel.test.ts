import { describe, expect, it } from 'vitest'
import samples from './workflowSamples.test.json'
import {
  applyStepDetailUpdateToWorkflow,
  addStepToWorkflow,
  createEmptyGeneralWorkflow,
  extractStudioNodes,
  parseWorkflowDefinition,
  toWorkflowWritePayload,
  updateStepDetailSequenceInWorkflow,
  updateStepNumberInWorkflow,
  updateStepTransitionsInWorkflow,
} from './workflowGraphModel'

describe('updateStepNumberInWorkflow', () => {
  it('swaps existing sequence numbers and keeps transition targets connected', () => {
    const workflow = createEmptyGeneralWorkflow()
    const nodes = extractStudioNodes(workflow).nodes
    workflow.tasks[0].steps[1] = {
      ...workflow.tasks[0].steps[1],
      configuration: {
        ...workflow.tasks[0].steps[1].configuration,
        transitions: { on_error: '1' },
      },
    }

    const updated = updateStepNumberInWorkflow(workflow, nodes[0].key, 2)
    const updatedNodes = extractStudioNodes(updated).nodes
    const moveNode = updatedNodes.find((node) => node.type === 'MOVE')
    const endNode = updatedNodes.find((node) => node.type === 'END')

    expect(moveNode?.stepSequence).toBe(2)
    expect(endNode?.stepSequence).toBe(1)
    expect(moveNode?.transitions.on_success).toBeUndefined()
    expect(endNode?.transitions.on_error).toBe('2')

    const payload = toWorkflowWritePayload(updated)
    expect(payload.steps.map((step) => step.sequence)).toEqual([1, 2])
    expect(payload.steps.every((step) => !('id' in step))).toBe(true)
    expect(payload.steps.map((step) => step.configuration.sequence)).toEqual(['1', '2'])
    expect(payload).not.toHaveProperty('tasks')
    expect(JSON.stringify(payload)).not.toContain('"S1"')
    expect(JSON.stringify(payload)).not.toContain('"S2"')
    expect(payload.status).toBe('Active')
  })

  describe('workflow detail step editing', () => {
    it('updates only the selected step fields and its allowed MOVE parameter', () => {
      const workflow = createEmptyGeneralWorkflow()
      const node = extractStudioNodes(workflow).nodes.find((item) => item.type === 'MOVE')
      expect(node).toBeDefined()
      if (!node) return

      const originalConfiguration = workflow.tasks[0].steps[0].configuration
      if (!originalConfiguration) return
      const updated = applyStepDetailUpdateToWorkflow(workflow, node.key, {
        name: 'Updated move',
        description: 'Updated description',
        paramsPatch: {
          speed_mode: 'PATROL',
          target: { x: 9, y: 9, theta: 1 },
          time: 99,
        },
      })
      const step = updated.tasks[0].steps[0]
      const configuration = step.configuration
      expect(configuration).not.toBeNull()
      if (!configuration) return
      const params = configuration.params as Record<string, unknown>

      expect(step.name).toBe('Updated move')
      expect(step.description).toBe('Updated description')
      expect(params.speed_mode).toBe('PATROL')
      expect(params.target).toBeNull()
      expect(params.time).toBeUndefined()
      expect(configuration).toMatchObject({
        sequence: originalConfiguration.sequence,
        transitions: originalConfiguration.transitions,
        policy: originalConfiguration.policy,
      })
    })

    it('swaps only the selected sequence fields and mirrors them in configuration', () => {
      const workflow = addStepToWorkflow(createEmptyGeneralWorkflow(), 'WAIT').workflow
      const nodes = extractStudioNodes(workflow).nodes
      const moveNode = nodes.find((node) => node.type === 'MOVE')
      const waitNode = nodes.find((node) => node.type === 'WAIT')
      expect(moveNode).toBeDefined()
      expect(waitNode).toBeDefined()
      if (!moveNode || !waitNode) return

      const before = workflow.tasks[0].steps.map((step) => ({
        id: step.id,
        configuration: step.configuration,
      }))
      const updated = updateStepDetailSequenceInWorkflow(workflow, moveNode.key, waitNode.stepSequence)
      const updatedById = new Map(updated.tasks[0].steps.map((step) => [step.id, step]))

      expect(updatedById.get(moveNode.key.split(':')[1])?.sequence).toBe(waitNode.stepSequence)
      expect(updatedById.get(waitNode.key.split(':')[1])?.sequence).toBe(moveNode.stepSequence)
      for (const previous of before) {
        const current = updatedById.get(previous.id)
        expect(current?.configuration).toEqual({
          ...previous.configuration,
          sequence: current?.sequence,
        })
      }
    })

    it('preserves uneditable configuration when serializing detail edits', () => {
      let workflow = addStepToWorkflow(createEmptyGeneralWorkflow(), 'NOTIFY').workflow
      const notifyStep = workflow.tasks[0].steps.find((step) => step.type === 'NOTIFY')
      expect(notifyStep).toBeDefined()
      if (!notifyStep) return

      notifyStep.configuration = {
        ...notifyStep.configuration,
        name: notifyStep.name,
        custom_policy: { enabled: true },
        params: { channel: 'CUSTOM', content: 'Before', message_type: 'KEEP' },
      }
      const node = extractStudioNodes(workflow).nodes.find((item) => item.type === 'NOTIFY')
      expect(node).toBeDefined()
      if (!node) return

      const updated = applyStepDetailUpdateToWorkflow(workflow, node.key, {
        paramsPatch: { content: 'After', channel: 'MUTATED' },
      })
      const payload = toWorkflowWritePayload(updated, { preserveStepConfiguration: true })
      const serialized = payload.steps.find((step) => step.type === 'NOTIFY')
      const params = serialized?.configuration.params as Record<string, unknown>

      expect(params).toEqual({ channel: 'CUSTOM', content: 'After', message_type: 'KEEP' })
      expect(serialized?.configuration.custom_policy).toEqual({ enabled: true })
      expect(serialized?.configuration.name).toBe(notifyStep.name)
    })
  })

  describe('parseWorkflowDefinition', () => {
    it.each(samples.map((steps, index) => ({ steps, index })))('preserves every configuration in supplied workflow $index', ({ steps, index }) => {
      const workflow = createEmptyGeneralWorkflow()
      const codes = ['SEARCH_AND_GUIDE_TO_BOOK', 'SEARCH_AND_GUIDE_TO_FACILITY', 'BOOKSHELF_INVENTORY', 'LIBRARY_PATROL', 'ROBOT_RETURN_AND_CHARGING']
      workflow.type = 'SYSTEM'
      workflow.code = codes[index]
      workflow.tasks[0].steps = steps.map((config, itemIndex) => ({
        id: `step-${itemIndex + 1}`,
        sequence: itemIndex + 1,
        type: config.type,
        name: 'name' in config && typeof config.name === 'string' ? config.name : `Step ${itemIndex + 1}`,
        configuration: config,
      }))
      const payload = toWorkflowWritePayload(workflow, { preserveStepConfiguration: true })
      expect(payload.code).toBe(codes[index])
      expect(payload.steps.map((step) => step.configuration)).toEqual(steps)
      const roundTrip = parseWorkflowDefinition(JSON.stringify(payload), workflow)
      expect(toWorkflowWritePayload(roundTrip, { preserveStepConfiguration: true })).toEqual(payload)
    })

    it('applies edited JSON fields back to the studio workflow', () => {
      const workflow = createEmptyGeneralWorkflow()
      const definition = toWorkflowWritePayload(workflow)
      definition.name = 'Edited from JSON'
      definition.steps[0].configuration.params = {
        target: { x: 4, y: 5, theta: 0 },
        speed_mode: 'FAST',
      }

      const updated = parseWorkflowDefinition(JSON.stringify(definition), workflow)
      const moveNode = extractStudioNodes(updated).nodes.find((node) => node.type === 'MOVE')

      expect(updated.name).toBe('Edited from JSON')
      expect(moveNode?.params.speed_mode).toBe('FAST')
      expect(moveNode?.params.target).toEqual({ x: 4, y: 5, theta: 0 })
    })

    it('rejects invalid JSON and definitions without the protected End step', () => {
      const workflow = createEmptyGeneralWorkflow()
      expect(() => parseWorkflowDefinition('{', workflow)).toThrow('JSON không hợp lệ')

      const definition = toWorkflowWritePayload(workflow)
      definition.steps = definition.steps.filter((step) => step.type !== 'END')
      expect(() => parseWorkflowDefinition(JSON.stringify(definition), workflow)).toThrow('bước Kết thúc')
    })
  })

  it('uses status and serializes Wait time and step names outside configuration', () => {
    let workflow = addStepToWorkflow(createEmptyGeneralWorkflow(), 'WAIT').workflow
    const waitStep = workflow.tasks[0].steps.find((step) => step.type === 'WAIT')
    expect(waitStep).toBeDefined()
    if (!waitStep) return

    waitStep.configuration = {
      ...waitStep.configuration,
      name: waitStep.name,
      params: { wait_for: 'DURATION', seconds: 8, timeout_sec: 8 },
    }

    const payload = toWorkflowWritePayload({ ...workflow, isActive: false })
    const serializedWait = payload.steps.find((step) => step.type === 'WAIT')
    const params = serializedWait?.configuration.params as Record<string, unknown>

    expect(payload.code).toBe(workflow.code ?? '')
    expect(payload.status).toBe('Draft')
    expect(serializedWait?.name).toBe(waitStep.name)
    expect(serializedWait?.configuration.name).toBe(waitStep.name)
    expect(params).toEqual({ time: 8 })
  })

  it('rebuilds the success path from consecutive sequences after a swap', () => {
    let workflow = createEmptyGeneralWorkflow()
    workflow = addStepToWorkflow(workflow, 'WAIT').workflow
    workflow = addStepToWorkflow(workflow, 'NOTIFY').workflow

    const moveNode = extractStudioNodes(workflow).nodes.find((node) => node.type === 'MOVE')
    expect(moveNode).toBeDefined()
    if (!moveNode) return

    workflow = updateStepTransitionsInWorkflow(workflow, moveNode.key, { on_success: '4' })
    const reordered = updateStepNumberInWorkflow(workflow, moveNode.key, 2)
    const { nodes, edges } = extractStudioNodes(reordered)
    const moveAfterSwap = nodes.find((node) => node.type === 'MOVE')
    const byKey = new Map(nodes.map((node) => [node.key, node]))

    expect(nodes.map((node) => node.stepSequence)).toEqual([1, 2, 3, 4])
    expect(moveAfterSwap?.stepSequence).toBe(2)
    expect(moveAfterSwap?.transitions.on_success).toBe('3')
    expect(edges.filter((edge) => edge.kind === 'success')).toHaveLength(3)
    expect(edges.filter((edge) => edge.kind === 'success').every((edge) => {
      const from = byKey.get(edge.fromKey)
      const to = byKey.get(edge.toKey)
      return Boolean(from && to && to.stepSequence === from.stepSequence + 1)
    })).toBe(true)
  })

  it('does not allow choosing a sequence that is not present', () => {
    const workflow = createEmptyGeneralWorkflow()
    const nodes = extractStudioNodes(workflow).nodes

    expect(updateStepNumberInWorkflow(workflow, nodes[0].key, 3)).toBe(workflow)
  })

  it('writes notifications to the robot speaker without a message type', () => {
    const workflow = addStepToWorkflow(createEmptyGeneralWorkflow(), 'NOTIFY').workflow
    const notifyStep = toWorkflowWritePayload(workflow).steps.find(
      (step) => step.type === 'NOTIFY',
    )
    const params = notifyStep?.configuration.params as Record<string, unknown>

    expect(params.channel).toBe('SPEAKER_TTS')
    expect(params).not.toHaveProperty('message_type')
  })
})

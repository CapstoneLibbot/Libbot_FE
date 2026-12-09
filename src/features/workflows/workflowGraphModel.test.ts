import { describe, expect, it } from 'vitest'
import {
  addStepToWorkflow,
  createEmptyGeneralWorkflow,
  extractStudioNodes,
  parseWorkflowDefinition,
  toWorkflowWritePayload,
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
    expect(payload.tasks[0].steps.map((step) => step.sequence)).toEqual([1, 2])
    expect(payload.tasks[0].steps.every((step) => !('id' in step))).toBe(true)
    expect(payload.tasks[0].steps.map((step) => step.configuration.sequence)).toEqual([1, 2])
    expect(JSON.stringify(payload)).not.toContain('"S1"')
    expect(JSON.stringify(payload)).not.toContain('"S2"')
  })

  describe('parseWorkflowDefinition', () => {
    it('applies edited JSON fields back to the studio workflow', () => {
      const workflow = createEmptyGeneralWorkflow()
      const definition = toWorkflowWritePayload(workflow)
      definition.name = 'Edited from JSON'
      definition.tasks[0].steps[0].configuration.params = {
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
      definition.tasks[0].steps = definition.tasks[0].steps.filter((step) => step.type !== 'END')
      expect(() => parseWorkflowDefinition(JSON.stringify(definition), workflow)).toThrow('bước Kết thúc')
    })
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
    const notifyStep = toWorkflowWritePayload(workflow).tasks[0].steps.find(
      (step) => step.type === 'NOTIFY',
    )
    const params = notifyStep?.configuration.params as Record<string, unknown>

    expect(params.channel).toBe('SPEAKER_TTS')
    expect(params).not.toHaveProperty('message_type')
  })
})

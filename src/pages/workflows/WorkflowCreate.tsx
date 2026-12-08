import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowLeft, Code2, GitFork, Save } from 'lucide-react'
import { useNavigate } from 'react-router'
import { apiErrorMessage } from '@/features/dispatch/api'
import {
  addStepToWorkflow,
  applyStepUpdateToWorkflow,
  createEmptyGeneralWorkflow,
  extractStudioNodes,
  moveStepInWorkflow,
  removeStepFromWorkflow,
  toWorkflowWritePayload,
  updateStepTransitionsInWorkflow,
  type StepTransitions,
} from '@/features/workflows/workflowGraphModel'
import { WorkflowStateGraph } from '@/features/workflows/WorkflowStateGraph'
import { WorkflowStepInspector } from '@/features/workflows/WorkflowStepInspector'
import { WorkflowStepPalette } from '@/features/workflows/WorkflowStepPalette'
import { shelfApi, type EndpointRecord } from '@/lib/shelfApi'
import {
  createWorkflowInApi,
  getWorkflowMetadataFromApi,
  type WorkflowRecord,
} from '@/lib/workflowApi'

function WorkflowCreate() {
  const navigate = useNavigate()
  const [workflow, setWorkflow] = useState<WorkflowRecord>(createEmptyGeneralWorkflow)
  const [allowedStepTypes, setAllowedStepTypes] = useState<string[]>([
    'MOVE',
    'WAIT',
    'NOTIFY',
    'OPEN_CAMERA',
    'CAPTURE_IMAGE',
    'END',
  ])
  const [endpoints, setEndpoints] = useState<EndpointRecord[]>([])
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(() => {
    const { nodes } = extractStudioNodes(workflow)
    return nodes[0]?.key ?? null
  })
  const [viewMode, setViewMode] = useState<'studio' | 'json'>('studio')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void getWorkflowMetadataFromApi()
      .then((meta) => {
        if (meta.customAllowedStepTypes?.length) {
          setAllowedStepTypes(meta.customAllowedStepTypes)
        }
      })
      .catch(() => {
        /* Fallback defaults already set */
      })

    void shelfApi
      .listEndpoints()
      .then((list) => setEndpoints(Array.isArray(list) ? list.filter((e) => e.isActive) : []))
      .catch(() => {
        /* Coordinates can still be entered manually */
      })
  }, [])

  const studio = useMemo(() => extractStudioNodes(workflow), [workflow])
  const selectedNode = useMemo(
    () => studio.nodes.find((n) => n.key === selectedNodeKey) ?? studio.nodes[0] ?? null,
    [studio.nodes, selectedNodeKey],
  )
  const allStepIds = useMemo(() => studio.nodes.map((n) => n.stepId), [studio.nodes])

  const handleAddOrDropStep = (stepType: string, insertIndex?: number) => {
    const result = addStepToWorkflow(workflow, stepType, insertIndex)
    setWorkflow(result.workflow)
    setSelectedNodeKey(result.newNodeKey)
    setError(null)
  }

  const handleMoveStep = (key: string, direction: 'up' | 'down') => {
    const result = moveStepInWorkflow(workflow, key, direction)
    setWorkflow(result.workflow)
    setSelectedNodeKey(result.nextSelectedKey)
  }

  const handleRemoveStep = (key: string) => {
    const next = removeStepFromWorkflow(workflow, key)
    setWorkflow(next)
    const { nodes } = extractStudioNodes(next)
    setSelectedNodeKey(nodes[0]?.key ?? null)
  }

  const handleChangeNode = (updates: {
    name?: string
    description?: string
    paramsPatch?: Record<string, unknown>
  }) => {
    if (!selectedNode) return
    setWorkflow((curr) => applyStepUpdateToWorkflow(curr, selectedNode.key, updates))
  }

  const handleChangeTransitions = (patch: Partial<StepTransitions>) => {
    if (!selectedNode) return
    setWorkflow((curr) => updateStepTransitionsInWorkflow(curr, selectedNode.key, patch))
  }

  const handleCreate = async () => {
    if (!workflow.name.trim()) {
      setError('Vui lòng nhập tên quy trình trước khi lưu.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const created = await createWorkflowInApi(toWorkflowWritePayload(workflow))
      navigate(`/workflows/${created.id}`)
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể tạo quy trình mới.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 sm:p-8">
      <div className="w-full space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/workflows')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#596174] transition hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-[#d7d9e2] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('studio')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'studio'
                    ? 'bg-primary text-white'
                    : 'text-[#596174] hover:bg-[#f5f4f8]'
                }`}
              >
                <GitFork className="h-3.5 w-3.5" />
                Studio kéo thả
              </button>
              <button
                type="button"
                onClick={() => setViewMode('json')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'json'
                    ? 'bg-primary text-white'
                    : 'text-[#596174] hover:bg-[#f5f4f8]'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                JSON Definition
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={saving}
              className="inline-flex h-9 items-center gap-2 bg-primary px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Đang tạo...' : 'Lưu & Tạo quy trình'}
            </button>
          </div>
        </div>

        <section className="rounded-lg border border-[#d9dce5] bg-white p-5">
          <div className="flex flex-wrap items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <Activity className="h-5 w-5 text-primary" />
            </div>
            <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="wf-name" className="block text-xs font-medium text-[#475569]">
                  Tên quy trình *
                </label>
                <input
                  id="wf-name"
                  type="text"
                  value={workflow.name}
                  onChange={(e) => setWorkflow((curr) => ({ ...curr, name: e.target.value }))}
                  placeholder="Ví dụ: Đi tới kệ A và chụp ảnh"
                  className="mt-1 h-9 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none focus:border-primary"
                />
              </div>
              <div>
                <label htmlFor="wf-desc" className="block text-xs font-medium text-[#475569]">
                  Mô tả
                </label>
                <input
                  id="wf-desc"
                  type="text"
                  value={workflow.description ?? ''}
                  onChange={(e) => setWorkflow((curr) => ({ ...curr, description: e.target.value }))}
                  placeholder="Mô tả ngắn mục đích của luồng..."
                  className="mt-1 h-9 w-full rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none focus:border-primary"
                />
              </div>
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <span className="block text-xs font-medium text-[#475569]">Loại quy trình</span>
                  <div className="mt-1 flex h-9 items-center rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 text-xs font-semibold text-[#334155]">
                    GENERAL — Quy trình tùy chỉnh
                  </div>
                </div>
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-[#d7d9e2] bg-white px-3 text-xs font-medium text-[#334155]">
                  <input
                    type="checkbox"
                    checked={workflow.isActive}
                    onChange={(e) => setWorkflow((curr) => ({ ...curr, isActive: e.target.checked }))}
                    className="h-4 w-4 accent-primary"
                  />
                  Kích hoạt
                </label>
              </div>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-md border border-[#f5c2c7] bg-[#f8d7da] px-4 py-3 text-sm text-[#842029]">
            {error}
          </div>
        )}

        {viewMode === 'studio' ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[260px_minmax(0,1fr)_380px]">
            <WorkflowStepPalette
              allowedStepTypes={allowedStepTypes}
              onAddStep={(type) => handleAddOrDropStep(type)}
            />
            <WorkflowStateGraph
              nodes={studio.nodes}
              edges={studio.edges}
              selectedKey={selectedNode?.key ?? null}
              onSelectNode={setSelectedNodeKey}
              editable
              onDropStep={handleAddOrDropStep}
              onMoveStep={handleMoveStep}
              onRemoveStep={handleRemoveStep}
            />
            <WorkflowStepInspector
              workflowType={workflow.type}
              isStructureLocked={false}
              node={selectedNode}
              endpoints={endpoints}
              allStepIds={allStepIds}
              onChangeNode={handleChangeNode}
              onChangeTransitions={handleChangeTransitions}
              onRemoveNode={
                selectedNode && studio.nodes.length > 1
                  ? () => handleRemoveStep(selectedNode.key)
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="rounded-lg border border-[#d9dce5] bg-[#0f172a] p-4">
            <pre className="max-h-[600px] overflow-auto font-mono text-xs leading-6 text-[#e2e8f0]">
              {JSON.stringify(toWorkflowWritePayload(workflow), null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  )
}

export default WorkflowCreate

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  Check,
  Code2,
  GitFork,
  Lock,
  Save,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import { apiErrorMessage } from '@/features/dispatch/api'
import {
  addStepToWorkflow,
  applyStepUpdateToWorkflow,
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
  getWorkflowFromApi,
  getWorkflowMetadataFromApi,
  updateWorkflowInApi,
  type WorkflowMetadata,
  type WorkflowRecord,
} from '@/lib/workflowApi'
import { WORKFLOW_TYPE_LABELS, type WorkflowType } from '@/types/workflow'

function WorkflowDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [workflow, setWorkflow] = useState<WorkflowRecord | null>(null)
  const [metadata, setMetadata] = useState<WorkflowMetadata | null>(null)
  const [endpoints, setEndpoints] = useState<EndpointRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'studio' | 'json'>('studio')

  const loadDetail = useCallback(async () => {
    if (!id) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [wf, meta, eps] = await Promise.all([
        getWorkflowFromApi(id),
        getWorkflowMetadataFromApi().catch(() => null),
        shelfApi.listEndpoints().catch(() => []),
      ])
      setWorkflow(wf)
      setMetadata(meta)
      setEndpoints(Array.isArray(eps) ? eps.filter((e) => e.isActive) : [])
      setDirty(false)
      const { nodes } = extractStudioNodes(wf)
      setSelectedNodeKey((prev) =>
        prev && nodes.some((n) => n.key === prev) ? prev : (nodes[0]?.key ?? null),
      )
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể tải thông tin quy trình.'))
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  const studio = useMemo(
    () => (workflow ? extractStudioNodes(workflow) : { nodes: [], edges: [] }),
    [workflow],
  )

  const selectedNode = useMemo(
    () => studio.nodes.find((n) => n.key === selectedNodeKey) ?? studio.nodes[0] ?? null,
    [studio.nodes, selectedNodeKey],
  )

  const typeMeta = useMemo(() => {
    if (!workflow) return null
    return (
      metadata?.workflowTypes.find(
        (item) => item.code.toUpperCase() === workflow.type.trim().toUpperCase(),
      ) ?? null
    )
  }, [metadata, workflow])

  const isStructureLocked = typeMeta?.isStructureLocked ?? false
  const typeLabel =
    typeMeta?.label ??
    WORKFLOW_TYPE_LABELS[workflow?.type.trim().toUpperCase() as WorkflowType] ??
    workflow?.type ??
    ''

  const handleChangeNode = (updates: {
    name?: string
    description?: string
    paramsPatch?: Record<string, unknown>
  }) => {
    if (!workflow || !selectedNode) return
    setWorkflow(applyStepUpdateToWorkflow(workflow, selectedNode.key, updates))
    setDirty(true)
    setSaveNotice(null)
  }

  const handleAddOrDropStep = (stepType: string, insertIndex?: number) => {
    if (!workflow || isStructureLocked) return
    const result = addStepToWorkflow(workflow, stepType, insertIndex)
    setWorkflow(result.workflow)
    setSelectedNodeKey(result.newNodeKey)
    setDirty(true)
    setSaveNotice(null)
  }

  const handleMoveStep = (key: string, direction: 'up' | 'down') => {
    if (!workflow || isStructureLocked) return
    const result = moveStepInWorkflow(workflow, key, direction)
    setWorkflow(result.workflow)
    setSelectedNodeKey(result.nextSelectedKey)
    setDirty(true)
    setSaveNotice(null)
  }

  const handleRemoveStep = (key: string) => {
    if (!workflow || isStructureLocked) return
    const next = removeStepFromWorkflow(workflow, key)
    setWorkflow(next)
    const { nodes } = extractStudioNodes(next)
    setSelectedNodeKey(nodes[0]?.key ?? null)
    setDirty(true)
    setSaveNotice(null)
  }

  const handleChangeTransitions = (patch: Partial<StepTransitions>) => {
    if (!workflow || !selectedNode || isStructureLocked) return
    setWorkflow(updateStepTransitionsInWorkflow(workflow, selectedNode.key, patch))
    setDirty(true)
    setSaveNotice(null)
  }

  const handleSave = async () => {
    if (!workflow || !id || saving) return
    setSaving(true)
    setError(null)
    setSaveNotice(null)
    try {
      const updated = await updateWorkflowInApi(id, toWorkflowWritePayload(workflow))
      setWorkflow(updated)
      setDirty(false)
      setSaveNotice('Đã lưu cấu hình quy trình thành công.')
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể lưu thay đổi quy trình.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-full bg-[#f9f7fd] p-6 sm:p-8">
        <div className="w-full rounded-lg border border-[#d9dce5] bg-white px-6 py-16 text-center text-sm text-[#687386]">
          Đang tải studio quy trình...
        </div>
      </div>
    )
  }

  if (!workflow) {
    return (
      <div className="min-h-full bg-[#f9f7fd] p-6 sm:p-8">
        <div className="w-full">
          <button
            type="button"
            onClick={() => navigate('/workflows')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#596174] transition hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách
          </button>
          <div className="mt-6 border border-[#d9dce5] bg-white px-6 py-12 text-center">
            <h1 className="text-lg font-semibold text-[#252933]">Không tìm thấy quy trình</h1>
            <p className="mt-2 text-sm text-[#687386]">
              {error ?? 'Quy trình có thể đã bị xóa hoặc mã không hợp lệ.'}
            </p>
          </div>
        </div>
      </div>
    )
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
                Sơ đồ & Tham số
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
              onClick={() => void handleSave()}
              disabled={!dirty || saving}
              className="inline-flex h-9 items-center gap-2 bg-primary px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </div>

        <section className="border border-[#d9dce5] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10">
                <Activity className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#eef0f6] px-2.5 py-0.5 text-xs font-semibold text-[#3f4654]">
                    {typeLabel}
                  </span>
                  {isStructureLocked && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4df] px-2.5 py-0.5 text-xs font-medium text-[#946200]">
                      <Lock className="h-3 w-3" />
                      Luồng hệ thống — Chỉ chỉnh sửa tham số
                    </span>
                  )}
                </div>
                <h1 className="mt-1.5 break-words text-xl font-bold text-[#17181c]">
                  {workflow.name}
                </h1>
                {workflow.description && (
                  <p className="mt-1 text-sm text-[#596174]">{workflow.description}</p>
                )}
              </div>
            </div>

            <span
              className={`inline-flex min-w-[110px] justify-center rounded-full px-3 py-1 text-xs font-semibold ${
                workflow.isActive
                  ? 'bg-[#e8f5ed] text-[#237a45]'
                  : 'bg-[#f0eff2] text-[#626776]'
              }`}
            >
              {workflow.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}
            </span>
          </div>
        </section>

        {error && (
          <div className="border border-[#f5c2c7] bg-[#f8d7da] px-4 py-3 text-sm text-[#842029]">
            {error}
          </div>
        )}

        {saveNotice && (
          <div className="flex items-center gap-2 border border-[#badbcc] bg-[#d1e7dd] px-4 py-3 text-sm text-[#0f5132]">
            <Check className="h-4 w-4 shrink-0" />
            {saveNotice}
          </div>
        )}

        {viewMode === 'studio' ? (
          isStructureLocked ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="min-w-0 lg:col-span-2">
                <WorkflowStateGraph
                  nodes={studio.nodes}
                  edges={studio.edges}
                  selectedKey={selectedNode?.key ?? null}
                  onSelectNode={setSelectedNodeKey}
                />
              </div>
              <div className="min-w-0 lg:col-span-1">
                <WorkflowStepInspector
                  workflowType={workflow.type}
                  isStructureLocked={isStructureLocked}
                  node={selectedNode}
                  onChangeNode={handleChangeNode}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[260px_minmax(0,1fr)_380px]">
              <WorkflowStepPalette
                allowedStepTypes={metadata?.customAllowedStepTypes}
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
                allStepIds={studio.nodes.map((n) => n.stepId)}
                onChangeNode={handleChangeNode}
                onChangeTransitions={handleChangeTransitions}
                onRemoveNode={
                  selectedNode && studio.nodes.length > 1
                    ? () => handleRemoveStep(selectedNode.key)
                    : undefined
                }
              />
            </div>
          )
        ) : (
          <div className="border border-[#d9dce5] bg-[#0f172a] p-4">
            <pre className="max-h-[600px] overflow-auto font-mono text-xs leading-6 text-[#e2e8f0]">
              {JSON.stringify(toWorkflowWritePayload(workflow), null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  )
}

export default WorkflowDetail

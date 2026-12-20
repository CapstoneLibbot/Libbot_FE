import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  Check,
  Code2,
  GitFork,
  Pencil,
  Plus,
  Save,
  X,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { apiErrorMessage } from '@/features/operations/api'
import {
  addStepToWorkflow,
  applyStepDetailUpdateToWorkflow,
  extractStudioNodes,
  moveStepInWorkflow,
  parseWorkflowDefinition,
  removeStepFromWorkflow,
  toWorkflowWritePayload,
  updateStepDetailSequenceInWorkflow,
} from '@/features/workflows/workflowGraphModel'
import { WorkflowStateGraph } from '@/features/workflows/WorkflowStateGraph'
import { WorkflowStepInspector } from '@/features/workflows/WorkflowStepInspector'
import { WorkflowStepPalette } from '@/features/workflows/WorkflowStepPalette'
import {
  getWorkflowFromApi,
  getWorkflowMetadataFromApi,
  updateWorkflowInApi,
  type WorkflowMetadata,
  type WorkflowRecord,
} from '@/lib/workflowApi'
import { getWorkflowTypeLabel, WorkflowStatus } from '@/types/workflow'

function formatWorkflowDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN')
}

function WorkflowDetail() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [workflow, setWorkflow] = useState<WorkflowRecord | null>(null)
  const [metadata, setMetadata] = useState<WorkflowMetadata | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [stepDraft, setStepDraft] = useState<WorkflowRecord | null>(null)
  const [workflowInfoDraft, setWorkflowInfoDraft] = useState<{
    name: string
    description: string
    status: WorkflowStatus
  } | null>(null)
  const [jsonEditing, setJsonEditing] = useState(false)
  const [jsonDraft, setJsonDraft] = useState('')
  const [jsonOriginal, setJsonOriginal] = useState('')
  const [jsonError, setJsonError] = useState<string | null>(null)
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
      const [wf, meta] = await Promise.all([
        getWorkflowFromApi(id),
        getWorkflowMetadataFromApi().catch(() => null),
      ])
      setWorkflow(wf)
      setMetadata(meta)
      setStepDraft(null)
      setWorkflowInfoDraft(null)
      setJsonEditing(false)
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

  useEffect(() => {
    const navigationState = location.state
    if (
      !navigationState ||
      typeof navigationState !== 'object' ||
      !('successMessage' in navigationState) ||
      typeof navigationState.successMessage !== 'string'
    ) {
      return
    }

    setSaveNotice(navigationState.successMessage)
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: null,
    })
  }, [location.hash, location.pathname, location.search, location.state, navigate])

  const studio = useMemo(
    () => (workflow ? extractStudioNodes(workflow) : { nodes: [], edges: [] }),
    [workflow],
  )

  const selectedNode = useMemo(
    () => studio.nodes.find((n) => n.key === selectedNodeKey) ?? studio.nodes[0] ?? null,
    [studio.nodes, selectedNodeKey],
  )
  const draftStudio = useMemo(
    () => (stepDraft ? extractStudioNodes(stepDraft) : studio),
    [stepDraft, studio],
  )
  const inspectorNode = useMemo(
    () => draftStudio.nodes.find((node) => node.key === selectedNodeKey) ?? selectedNode,
    [draftStudio.nodes, selectedNode, selectedNodeKey],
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
  const typeLabel = workflow
    ? getWorkflowTypeLabel(workflow.type, workflow.code)
    : typeMeta?.label ?? ''
  const isGeneralWorkflow = workflow?.type.trim().toUpperCase() === 'GENERAL'
  const isAnyEditing = Boolean(stepDraft || workflowInfoDraft || jsonEditing)
  const workflowStatusLabel = workflow?.status === WorkflowStatus.Draft
    ? 'Bản nháp'
    : workflow?.status === WorkflowStatus.Inactive
      ? 'Ngừng hoạt động'
      : workflow?.isActive
        ? 'Đang hoạt động'
        : 'Bản nháp'
  const workflowIsActive = workflow?.status === WorkflowStatus.Active || (!workflow?.status && workflow?.isActive === true)
  const showStepPalette = isGeneralWorkflow && !isAnyEditing && !saving

  const persistWorkflowUpdate = async (
    nextWorkflow: WorkflowRecord,
    successMessage: string,
  ): Promise<WorkflowRecord | null> => {
    if (!id || saving) return null
    setSaving(true)
    setError(null)
    setSaveNotice(null)
    try {
      const updated = await updateWorkflowInApi(
        id,
        toWorkflowWritePayload(nextWorkflow, { preserveStepConfiguration: true }),
      )
      setWorkflow(updated)
      setSaveNotice(successMessage)
      return updated
    } catch (cause) {
      setError(apiErrorMessage(cause, 'Không thể lưu thay đổi quy trình.'))
      return null
    } finally {
      setSaving(false)
    }
  }

  const handleChangeNode = (updates: {
    name?: string
    description?: string
    paramsPatch?: Record<string, unknown>
  }) => {
    if (!stepDraft || !inspectorNode || saving) return
    setStepDraft((current) =>
      current
        ? applyStepDetailUpdateToWorkflow(current, inspectorNode.key, updates)
        : current,
    )
  }

  const handleChangeStepNumber = (sequence: number) => {
    if (!stepDraft || !inspectorNode || saving) return
    setStepDraft((current) =>
      current
        ? updateStepDetailSequenceInWorkflow(current, inspectorNode.key, sequence)
        : current,
    )
  }

  const handleCancelStepEdit = () => {
    setStepDraft(null)
    setError(null)
  }

  const handleSaveStep = async () => {
    if (!stepDraft) return
    const updated = await persistWorkflowUpdate(stepDraft, 'Đã lưu thay đổi bước thành công.')
    if (!updated) return
    setStepDraft(null)
    const { nodes } = extractStudioNodes(updated)
    setSelectedNodeKey((current) =>
      current && nodes.some((node) => node.key === current) ? current : nodes[0]?.key ?? null,
    )
  }

  const handleSaveWorkflowInfo = async () => {
    if (!workflow || !workflowInfoDraft) return
    if (!workflowInfoDraft.name.trim()) {
      setError('Vui lòng nhập tên quy trình.')
      return
    }
    const updated = await persistWorkflowUpdate({
      ...workflow,
      name: workflowInfoDraft.name.trim(),
      description: workflowInfoDraft.description.trim(),
      status: workflowInfoDraft.status,
      isActive: workflowInfoDraft.status === WorkflowStatus.Active,
    }, 'Đã lưu thông tin quy trình.')
    if (updated) setWorkflowInfoDraft(null)
  }

  const handleStartJsonEdit = () => {
    if (!workflow) return
    const source = JSON.stringify(
      toWorkflowWritePayload(workflow, { preserveStepConfiguration: true }),
      null,
      2,
    )
    setJsonDraft(source)
    setJsonOriginal(source)
    setJsonError(null)
    setJsonEditing(true)
  }

  const handleCancelJsonEdit = () => {
    setJsonDraft('')
    setJsonOriginal('')
    setJsonError(null)
    setJsonEditing(false)
  }

  const handleSaveJsonEdit = async () => {
    if (!workflow || !id || saving) return
    let updatedWorkflow: WorkflowRecord
    try {
      updatedWorkflow = parseWorkflowDefinition(jsonDraft, workflow)
      if (updatedWorkflow.type.trim().toUpperCase() !== workflow.type.trim().toUpperCase()) {
        throw new Error('Không thể thay đổi loại quy trình trong chế độ sửa mã JSON.')
      }
    } catch (cause) {
      setJsonError(cause instanceof Error ? cause.message : 'Không thể đọc JSON quy trình.')
      return
    }

    const updated = await persistWorkflowUpdate(updatedWorkflow, 'Đã lưu mã JSON quy trình.')
    if (updated) {
      handleCancelJsonEdit()
      const { nodes } = extractStudioNodes(updated)
      setSelectedNodeKey((current) =>
        current && nodes.some((node) => node.key === current) ? current : nodes[0]?.key ?? null,
      )
    }
  }

  const persistStructureChange = async (
    nextWorkflow: WorkflowRecord,
    preferredSequence: number,
    preferredType?: string,
    successMessage = 'Đã cập nhật cấu trúc quy trình.',
  ) => {
    if (!isGeneralWorkflow || isAnyEditing || saving) return
    const updated = await persistWorkflowUpdate(nextWorkflow, successMessage)
    if (!updated) return
    const { nodes } = extractStudioNodes(updated)
    const preferred = nodes.find(
      (node) =>
        node.stepSequence === preferredSequence &&
        (!preferredType || node.type === preferredType),
    )
    setSelectedNodeKey(preferred?.key ?? nodes[0]?.key ?? null)
  }

  const handleAddStep = (stepType: string, insertIndex?: number) => {
    if (!workflow) return
    const result = addStepToWorkflow(workflow, stepType, insertIndex)
    const newNode = extractStudioNodes(result.workflow).nodes.find(
      (node) => node.key === result.newNodeKey,
    )
    if (newNode) {
      void persistStructureChange(result.workflow, newNode.stepSequence, newNode.type, 'Đã thêm bước vào quy trình.')
    }
  }

  const handleMoveStep = (key: string, direction: 'up' | 'down') => {
    if (!workflow) return
    const result = moveStepInWorkflow(workflow, key, direction)
    const moved = extractStudioNodes(result.workflow).nodes.find(
      (node) => node.key === result.nextSelectedKey,
    )
    if (moved) {
      void persistStructureChange(result.workflow, moved.stepSequence, moved.type, 'Đã cập nhật thứ tự bước.')
    }
  }

  const handleRemoveStep = (key: string) => {
    if (!workflow) return
    const removed = studio.nodes.find((node) => node.key === key)
    if (!removed || studio.nodes.length <= 1) return
    const next = removeStepFromWorkflow(workflow, key)
    void persistStructureChange(next, Math.max(1, removed.stepSequence - 1), undefined, 'Đã xóa bước khỏi quy trình.')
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
    <div className="h-full min-h-0 overflow-hidden bg-[#f9f7fd] p-5 sm:p-8">
      <div className="flex h-full min-h-0 w-full flex-col gap-4">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/workflows')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#596174] transition hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/tasks/create?workflowId=${encodeURIComponent(workflow.id)}`)}
              disabled={!workflowIsActive || isAnyEditing || saving}
              title={!workflowIsActive ? 'Chỉ workflow đang hoạt động mới tạo được nhiệm vụ.' : undefined}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-white transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo nhiệm vụ với quy trình
            </button>
            <div className="inline-flex border border-[#d7d9e2] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('studio')}
                disabled={isAnyEditing}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'studio'
                    ? 'bg-primary text-white'
                    : 'text-[#596174] hover:bg-[#f5f4f8]'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <GitFork className="h-3.5 w-3.5" />
                Sơ đồ kéo thả
              </button>
              <button
                type="button"
                onClick={() => setViewMode('json')}
                disabled={isAnyEditing}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'json'
                    ? 'bg-primary text-white'
                    : 'text-[#596174] hover:bg-[#f5f4f8]'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Mã Json
              </button>
            </div>
          </div>
        </div>

        <section className="shrink-0 border border-[#d9dce5] bg-white p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <Activity className="h-5 w-5 text-primary" />
            </div>
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-5 gap-y-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="md:col-start-1 md:row-start-1">
                {workflowInfoDraft ? (
                  <>
                    <label htmlFor="workflow-name" className="block text-xs font-medium text-[#475569]">
                      Tên quy trình
                    </label>
                    <input
                      id="workflow-name"
                      value={workflowInfoDraft.name}
                      onChange={(event) => setWorkflowInfoDraft((current) =>
                        current ? { ...current, name: event.target.value } : current,
                      )}
                      className="mt-1 h-9 w-full rounded-md border border-[#d7d9e2] px-3 text-base font-semibold text-[#17181c] outline-none focus:border-primary"
                    />
                  </>
                ) : (
                  <h1 className="break-words text-xl font-bold text-[#17181c]">
                    {workflow.name}
                  </h1>
                )}
              </div>

              <div className="flex flex-col items-center text-center md:col-start-2 md:row-start-1">
                <span className="text-xs font-medium text-[#64748b]">Loại quy trình</span>
                <span className="mt-1 font-semibold text-[#334155]">
                  {typeLabel} ({workflow.type})
                </span>
              </div>

              <div className="flex items-center justify-start gap-2 md:col-start-3 md:row-start-1 md:justify-end">
                {workflowInfoDraft ? (
                  <div>
                    <label htmlFor="workflow-status" className="sr-only">Trạng thái</label>
                    <select
                      id="workflow-status"
                      value={workflowInfoDraft.status}
                      onChange={(event) => setWorkflowInfoDraft((current) =>
                        current
                          ? { ...current, status: event.target.value as WorkflowStatus }
                          : current,
                      )}
                      className="h-9 rounded-md border border-[#d7d9e2] bg-white px-3 text-sm text-[#17181c] outline-none focus:border-primary"
                    >
                      <option value={WorkflowStatus.Draft}>Bản nháp</option>
                      <option value={WorkflowStatus.Active}>Đang hoạt động</option>
                      <option value={WorkflowStatus.Inactive}>Ngừng hoạt động</option>
                    </select>
                  </div>
                ) : (
                  <span
                    className={`inline-flex min-w-[110px] justify-center rounded-full px-3 py-1 text-xs font-semibold ${
                      workflowIsActive
                        ? 'bg-[#e8f5ed] text-[#237a45]'
                        : workflow.status === WorkflowStatus.Draft
                          ? 'bg-[#fff4df] text-[#946200]'
                          : 'bg-[#f0eff2] text-[#626776]'
                    }`}
                  >
                    {workflowStatusLabel}
                  </span>
                )}
                {!workflowInfoDraft && (
                  <button
                    type="button"
                    aria-label="Chỉnh sửa thông tin quy trình"
                    title="Chỉnh sửa thông tin quy trình"
                    disabled={isAnyEditing || saving}
                    onClick={() => {
                      setError(null)
                      setSaveNotice(null)
                      setWorkflowInfoDraft({
                        name: workflow.name,
                        description: workflow.description ?? '',
                        status:
                          workflow.status ??
                          (workflow.isActive ? WorkflowStatus.Active : WorkflowStatus.Draft),
                      })
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#d7d9e2] bg-white text-[#475569] transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="md:col-span-2 md:col-start-1 md:row-start-2">
                {workflowInfoDraft ? (
                  <>
                    <label htmlFor="workflow-description" className="block text-xs font-medium text-[#475569]">
                      Mô tả
                    </label>
                    <textarea
                      id="workflow-description"
                      rows={2}
                      value={workflowInfoDraft.description}
                      onChange={(event) => setWorkflowInfoDraft((current) =>
                        current ? { ...current, description: event.target.value } : current,
                      )}
                      className="mt-1 w-full resize-y rounded-md border border-[#d7d9e2] p-2 text-sm text-[#17181c] outline-none focus:border-primary"
                    />
                  </>
                ) : (
                  <p className="text-sm text-[#596174]">
                    {workflow.description || 'Chưa có mô tả'}
                  </p>
                )}
              </div>

              <div className="text-left md:col-start-3 md:row-start-2 md:self-end md:text-right">
                <span className="block text-xs font-medium text-[#64748b]">Ngày tạo</span>
                <span className="mt-1 block text-xs font-semibold text-[#334155]">
                  {formatWorkflowDate(workflow.createdAt)}
                </span>
              </div>
            </div>
          </div>
          {workflowInfoDraft && (
            <div className="mt-4 flex justify-end gap-2 border-t border-[#eceef4] pt-4">
              <button
                type="button"
                onClick={() => {
                  setWorkflowInfoDraft(null)
                  setError(null)
                }}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#d7d9e2] bg-white px-3 py-2 text-xs font-semibold text-[#475569] disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleSaveWorkflowInfo()}
                disabled={saving || (
                  workflowInfoDraft.name === workflow.name &&
                  workflowInfoDraft.description === (workflow.description ?? '') &&
                  workflowInfoDraft.status === (
                    workflow.status ??
                    (workflow.isActive ? WorkflowStatus.Active : WorkflowStatus.Draft)
                  )
                )}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Đang lưu...' : 'Lưu thông tin'}
              </button>
            </div>
          )}
        </section>

        {error && (
          <div className="shrink-0 border border-[#f5c2c7] bg-[#f8d7da] px-4 py-3 text-sm text-[#842029]">
            {error}
          </div>
        )}

        {saveNotice && (
          <div className="flex shrink-0 items-center gap-2 border border-[#badbcc] bg-[#d1e7dd] px-4 py-3 text-sm text-[#0f5132]">
            <Check className="h-4 w-4 shrink-0" />
            {saveNotice}
          </div>
        )}

        {viewMode === 'studio' ? (
          <div className={`grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-4 overflow-y-auto xl:grid-rows-1 xl:overflow-hidden ${
            showStepPalette
              ? 'xl:grid-cols-[260px_minmax(0,1fr)_380px]'
              : 'xl:grid-cols-[minmax(0,1fr)_380px]'
          }`}>
            {showStepPalette && (
              <div className="min-h-[400px] min-w-0 overflow-hidden xl:min-h-0">
                <WorkflowStepPalette
                  allowedStepTypes={['MOVE', 'WAIT', 'NOTIFY', 'END']}
                  onAddStep={handleAddStep}
                />
              </div>
            )}
            <div className="min-h-[400px] min-w-0 overflow-hidden xl:min-h-0">
              <WorkflowStateGraph
                nodes={studio.nodes}
                edges={studio.edges}
                selectedKey={selectedNode?.key ?? null}
                onSelectNode={(key) => {
                  if (!isAnyEditing) setSelectedNodeKey(key)
                }}
                editable={isGeneralWorkflow && !isAnyEditing && !saving}
                showStepNumbers={isGeneralWorkflow}
                fillContainer
                onDropStep={isGeneralWorkflow ? handleAddStep : undefined}
                onMoveStep={isGeneralWorkflow ? handleMoveStep : undefined}
                onRemoveStep={isGeneralWorkflow ? handleRemoveStep : undefined}
              />
            </div>
            <div className="min-h-[400px] min-w-0 overflow-hidden xl:min-h-0">
              <WorkflowStepInspector
                workflowType={workflow.code ?? workflow.type}
                isStructureLocked={isStructureLocked}
                allowMoveTargetModeSelection={isGeneralWorkflow}
                node={inspectorNode}
                allStepIds={draftStudio.nodes.map((node) => node.stepId)}
                stepEditOnly
                isEditing={Boolean(stepDraft)}
                isSaving={saving}
                onStartEdit={
                  !isAnyEditing
                    ? () => {
                        setError(null)
                        setSaveNotice(null)
                        setStepDraft(workflow)
                      }
                    : undefined
                }
                onCancelEdit={handleCancelStepEdit}
                onSaveEdit={() => void handleSaveStep()}
                onChangeStepNumber={handleChangeStepNumber}
                onChangeNode={handleChangeNode}
                onRemoveNode={
                  isGeneralWorkflow && !isAnyEditing && studio.nodes.length > 1 && inspectorNode
                    ? () => handleRemoveStep(inspectorNode.key)
                    : undefined
                }
              />
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden border border-[#d9dce5] bg-[#0f172a] p-4">
            {!jsonEditing && (
              <div className="flex flex-wrap items-center justify-end gap-3">
                {!isGeneralWorkflow && <span className="text-xs text-[#cbd5e1]">Quy trình hệ thống phải giữ nguyên số lượng, thứ tự và loại bước.</span>}
                <button
                  type="button"
                  onClick={handleStartJsonEdit}
                  disabled={Boolean(stepDraft || workflowInfoDraft || saving)}
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-[#475569] bg-[#1e293b] px-3 text-xs font-semibold text-[#e2e8f0] transition hover:border-primary hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Chỉnh sửa mã JSON
                </button>
              </div>
            )}
            {jsonError && (
              <div role="alert" className="shrink-0 rounded-md border border-[#f5c2c7] bg-[#f8d7da] px-4 py-3 text-sm text-[#842029]">
                {jsonError}
              </div>
            )}
            {jsonEditing ? (
              <>
                <textarea
                  aria-label="Mã Json quy trình"
                  spellCheck={false}
                  value={jsonDraft}
                  onChange={(event) => {
                    setJsonDraft(event.target.value)
                    setJsonError(null)
                  }}
                  className="min-h-0 w-full flex-1 resize-none overflow-auto bg-[#0f172a] p-3 font-mono text-xs leading-6 text-[#e2e8f0] outline-none"
                />
                <div className="flex shrink-0 justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleCancelJsonEdit}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#475569] bg-[#1e293b] px-3 py-2 text-xs font-semibold text-[#e2e8f0] disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveJsonEdit()}
                    disabled={saving || jsonDraft === jsonOriginal}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Đang lưu...' : 'Lưu thông tin'}
                  </button>
                </div>
              </>
            ) : (
              <pre className="min-h-0 flex-1 overflow-auto font-mono text-xs leading-6 text-[#e2e8f0]">
                {JSON.stringify(
                  toWorkflowWritePayload(workflow, { preserveStepConfiguration: true }),
                  null,
                  2,
                )}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default WorkflowDetail

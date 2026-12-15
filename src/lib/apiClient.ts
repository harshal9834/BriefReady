import type {
  AcceptanceCriterionRecord,
  AnalysisStageId,
  ConflictResolutionStatus,
  ProjectBriefRecord,
  ProjectDetailRecord,
  ProjectIntelligenceSnapshot,
  ProjectSummaryRecord,
  RequirementConflictRecord,
  RequirementDependencyEdgeRecord,
  RequirementDuplicateRecord,
  RequirementRecord,
  RequirementStatus,
  RequirementVersionRecord,
  ScopeChangeReportRecord,
} from '../types/briefready.ts';
import type {
  ActionItemPriority,
  ActionItemStatus,
  DecisionType,
  KnowledgeGraphRelationType,
  KnowledgeSourceType,
  ProjectActionItemRecord,
  ProjectDecisionHistoryRecord,
  ProjectDecisionRecord,
  ProjectKnowledgeBundle,
  ProjectKnowledgeItemRecord,
  ProjectKnowledgeLinkRecord,
  ProjectKnowledgeSearchResult,
} from '../types/knowledge.ts';
import type { RequirementGapRecord } from '../types/meetings.ts';

export interface ProjectMeetingGapItem extends RequirementGapRecord {
  meetingTitle: string;
  meetingDate: string;
}

export class ApiError extends Error {
  public readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function parseErrorResponse(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // fall through
  }
  return `Request failed (${res.status}). Please try again.`;
}

export async function fetchHealth(): Promise<{ status: string; groqConfigured: boolean }> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    return { status: 'error', groqConfigured: false };
  }
  return res.json();
}

export async function fetchProjects(token: string): Promise<ProjectSummaryRecord[]> {
  const res = await fetch('/api/projects', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.projects ?? [];
}

export async function fetchProjectById(
  token: string,
  projectId: number
): Promise<ProjectDetailRecord> {
  const res = await fetch(`/api/projects/${projectId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.project;
}

export async function createManualProjectApi(
  token: string,
  payload: { title: string; originalRequest: string; summary?: string }
): Promise<ProjectDetailRecord> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.project;
}

export async function updateProjectMetaApi(
  token: string,
  projectId: number,
  updates: { title?: string; summary?: string }
): Promise<ProjectDetailRecord> {
  const res = await fetch(`/api/projects/${projectId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.project;
}

export async function deleteProjectById(
  token: string,
  projectId: number
): Promise<void> {
  const res = await fetch(`/api/projects/${projectId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
}

export async function fetchProjectRequirements(
  token: string,
  projectId: number,
  status?: RequirementStatus
): Promise<RequirementRecord[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await fetch(`/api/projects/${projectId}/requirements${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.requirements ?? [];
}

export async function createRequirementApi(
  token: string,
  projectId: number,
  payload: {
    title: string;
    description: string;
    status: RequirementStatus;
    category: string;
    sourceQuote?: string | null;
    reason?: string | null;
    whatNeedsClarification?: string | null;
    clarificationQuestion?: string | null;
  }
): Promise<{ project: ProjectDetailRecord; requirement: RequirementRecord }> {
  const res = await fetch(`/api/projects/${projectId}/requirements`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  return res.json();
}

export async function deleteRequirementApi(
  token: string,
  projectId: number,
  requirementId: number
): Promise<ProjectDetailRecord> {
  const res = await fetch(
    `/api/projects/${projectId}/requirements/${requirementId}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.project;
}

export async function fetchProjectGaps(
  token: string,
  projectId: number
): Promise<ProjectMeetingGapItem[]> {
  const res = await fetch(`/api/projects/${projectId}/gaps`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.gaps ?? [];
}

export async function updateProjectBrief(
  token: string,
  projectId: number,
  brief: Omit<ProjectBriefRecord, 'id' | 'projectId' | 'updatedAt'>
): Promise<ProjectBriefRecord> {
  const res = await fetch(`/api/projects/${projectId}/brief`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(brief),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.brief;
}

export async function updateClarification(
  token: string,
  projectId: number,
  payload: {
    clarificationId: number;
    question?: string;
    isResolved?: boolean;
    clientAnswer?: string | null;
    priority?: 'critical' | 'important' | 'optional';
    relatedRequirementUpdate?: {
      requirementId: number;
      title?: string;
      description?: string;
      status?: RequirementStatus;
    };
  }
): Promise<ProjectDetailRecord> {
  const res = await fetch(`/api/projects/${projectId}/clarifications`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.project;
}

export async function updateRequirement(
  token: string,
  projectId: number,
  requirementId: number,
  updates: {
    title?: string;
    description?: string;
    status?: RequirementStatus;
    category?: string;
    changeReason?: string;
  }
): Promise<ProjectDetailRecord> {
  const res = await fetch(`/api/projects/${projectId}/requirements/${requirementId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.project;
}

export async function readSseJsonStream<TEvent>(
  res: Response,
  onEvent: (event: TEvent) => void
): Promise<void> {
  const reader = res.body?.getReader();
  if (!reader) {
    throw new ApiError('Unable to read stream from server.', 500);
  }

  const decoder = new TextDecoder();
  let buffer = '';

  const processFrames = (frames: string[]) => {
    for (const frame of frames) {
      const dataLines = frame
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim());

      if (dataLines.length === 0) continue;

      let parsed: TEvent;
      try {
        parsed = JSON.parse(dataLines.join('\n')) as TEvent;
      } catch {
        continue;
      }
      onEvent(parsed);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';
    processFrames(frames);
  }

  if (buffer.trim()) {
    processFrames([buffer]);
  }
}

export async function analyzeRequestStream(
  token: string,
  payload: { originalRequest: string; projectTitle?: string },
  onStage: (stage: AnalysisStageId, label: string) => void
): Promise<ProjectDetailRecord> {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('text/event-stream')) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }

  let completedProject: ProjectDetailRecord | null = null;

  await readSseJsonStream<{
    type: 'stage' | 'complete' | 'error';
    stage?: AnalysisStageId;
    label?: string;
    project?: ProjectDetailRecord;
    error?: string;
    statusCode?: number;
  }>(res, (parsed) => {
    if (parsed.type === 'stage' && parsed.stage && parsed.label) {
      onStage(parsed.stage, parsed.label);
    } else if (parsed.type === 'error') {
      throw new ApiError(
        parsed.error || 'Requirement analysis failed.',
        parsed.statusCode || 500
      );
    } else if (parsed.type === 'complete' && parsed.project) {
      completedProject = parsed.project;
    }
  });

  if (!completedProject) {
    throw new ApiError('Analysis stream ended unexpectedly. Please try again.', 502);
  }

  return completedProject;
}

// --- Phase 3: Advanced AI Requirement Intelligence APIs ---

export async function fetchProjectIntelligenceApi(
  token: string,
  projectId: number
): Promise<ProjectIntelligenceSnapshot> {
  const res = await fetch(`/api/projects/${projectId}/intelligence`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.intelligence;
}

export async function runDeepIntelligenceApi(
  token: string,
  projectId: number,
  options: { force?: boolean } = {}
): Promise<{ intelligence: ProjectIntelligenceSnapshot; cached: boolean }> {
  const res = await fetch(`/api/projects/${projectId}/intelligence/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ force: Boolean(options.force) }),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  return res.json();
}

export async function generateAcceptanceCriteriaApi(
  token: string,
  projectId: number,
  requirementId: number,
  options: { force?: boolean } = {}
): Promise<{ criteria: AcceptanceCriterionRecord[]; cached: boolean }> {
  const res = await fetch(
    `/api/projects/${projectId}/requirements/${requirementId}/acceptance-criteria`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ force: Boolean(options.force) }),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  return res.json();
}

export async function updateAcceptanceCriterionApi(
  token: string,
  projectId: number,
  criterionId: number,
  updates: {
    criterionText?: string;
    approvalStatus?: 'ai_suggested' | 'approved' | 'rejected';
  }
): Promise<AcceptanceCriterionRecord> {
  const res = await fetch(
    `/api/projects/${projectId}/acceptance-criteria/${criterionId}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.criterion;
}

export async function applyRequirementDecisionApi(
  token: string,
  projectId: number,
  requirementId: number,
  action: 'approve' | 'reject' | 'propose' | 'reset_review',
  reason?: string
): Promise<{ project: ProjectDetailRecord; requirement: RequirementRecord }> {
  const res = await fetch(
    `/api/projects/${projectId}/requirements/${requirementId}/decision`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, reason }),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  return res.json();
}

export async function fetchRequirementHistoryApi(
  token: string,
  projectId: number,
  requirementId: number
): Promise<RequirementVersionRecord[]> {
  const res = await fetch(
    `/api/projects/${projectId}/requirements/${requirementId}/history`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.versions ?? [];
}

export async function resolveConflictApi(
  token: string,
  projectId: number,
  conflictId: number,
  payload: {
    resolutionStatus: Exclude<ConflictResolutionStatus, 'open'>;
    resolutionNote?: string;
    mergedTitle?: string;
    mergedDescription?: string;
  }
): Promise<RequirementConflictRecord> {
  const res = await fetch(`/api/projects/${projectId}/conflicts/${conflictId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.conflict;
}

export async function resolveDuplicateApi(
  token: string,
  projectId: number,
  duplicateId: number,
  payload: {
    action: 'merge' | 'retain_separate' | 'reject';
    mergedTitle?: string;
    mergedDescription?: string;
  }
): Promise<RequirementDuplicateRecord> {
  const res = await fetch(
    `/api/projects/${projectId}/duplicates/${duplicateId}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.duplicate;
}

export async function updateDependencyApprovalApi(
  token: string,
  projectId: number,
  dependencyId: number,
  approvalStatus: 'ai_suggested' | 'approved' | 'rejected'
): Promise<RequirementDependencyEdgeRecord> {
  const res = await fetch(
    `/api/projects/${projectId}/dependencies/${dependencyId}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ approvalStatus }),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.dependency;
}

export async function analyzeScopeChangeApi(
  token: string,
  projectId: number,
  requestText: string,
  options: { force?: boolean } = {}
): Promise<{ report: ScopeChangeReportRecord; deduplicated: boolean }> {
  const res = await fetch(`/api/projects/${projectId}/scope-changes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ requestText, force: Boolean(options.force) }),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  return res.json();
}

export async function decideScopeChangeApi(
  token: string,
  projectId: number,
  reportId: number,
  payload: {
    decision: 'approve' | 'reject';
    reviewNote?: string;
    addApprovedRequirement?: boolean;
  }
): Promise<ScopeChangeReportRecord> {
  const res = await fetch(`/api/projects/${projectId}/scope-changes/${reportId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.report;
}

// --- Phase 4: Centralized Project Knowledge System APIs ---

export async function fetchProjectKnowledgeApi(
  token: string,
  projectId: number,
  sourceType?: KnowledgeSourceType
): Promise<ProjectKnowledgeBundle> {
  const qs = sourceType ? `?sourceType=${encodeURIComponent(sourceType)}` : '';
  const res = await fetch(`/api/projects/${projectId}/knowledge${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.knowledge;
}

export async function syncProjectKnowledgeApi(
  token: string,
  projectId: number
): Promise<ProjectKnowledgeBundle> {
  const res = await fetch(`/api/projects/${projectId}/knowledge/sync`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.knowledge;
}

export async function updateProjectKnowledgeMetaApi(
  token: string,
  projectId: number,
  updates: {
    clientName?: string | null;
    targetTimeline?: string | null;
    budgetInfo?: string | null;
  }
): Promise<ProjectKnowledgeBundle> {
  const res = await fetch(`/api/projects/${projectId}/knowledge/meta`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.knowledge;
}

export async function addKnowledgeDocumentApi(
  token: string,
  projectId: number,
  payload: {
    sourceType: 'document' | 'client_request';
    title: string;
    content: string;
    sourceAuthor?: string;
    sourceLocation?: string;
    autoExtract?: boolean;
  }
): Promise<{
  item: ProjectKnowledgeItemRecord;
  extractedCounts: {
    requirements: number;
    decisions: number;
    actionItems: number;
    questions: number;
  };
}> {
  const res = await fetch(`/api/projects/${projectId}/knowledge/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  return res.json();
}

export async function searchProjectKnowledgeApi(
  token: string,
  projectId: number,
  query: string
): Promise<ProjectKnowledgeSearchResult> {
  const res = await fetch(`/api/projects/${projectId}/knowledge/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.result;
}

export async function createKnowledgeLinkApi(
  token: string,
  projectId: number,
  payload: {
    sourceKind: string;
    sourceId?: number | null;
    sourceLabel: string;
    relationType: KnowledgeGraphRelationType;
    targetKind: string;
    targetId?: number | null;
    targetLabel: string;
  }
): Promise<ProjectKnowledgeLinkRecord> {
  const res = await fetch(`/api/projects/${projectId}/knowledge/links`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.link;
}

export async function createDecisionApi(
  token: string,
  projectId: number,
  payload: {
    title: string;
    description: string;
    decisionType: DecisionType;
    relatedRequirementId?: number | null;
    sourceType?: string;
    sourceRef?: string;
    sourceQuote?: string | null;
    decisionMaker?: string | null;
    reason?: string | null;
  }
): Promise<ProjectDecisionRecord> {
  const res = await fetch(`/api/projects/${projectId}/decisions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.decision;
}

export async function updateDecisionApi(
  token: string,
  projectId: number,
  decisionId: number,
  payload: {
    action: 'approve' | 'reject' | 'supersede' | 'reset_pending' | 'edit';
    title?: string;
    description?: string;
    reason?: string;
    decisionMaker?: string;
    supersededByDecisionId?: number | null;
  }
): Promise<ProjectDecisionRecord> {
  const res = await fetch(`/api/projects/${projectId}/decisions/${decisionId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.decision;
}

export async function fetchDecisionHistoryApi(
  token: string,
  projectId: number,
  decisionId: number
): Promise<ProjectDecisionHistoryRecord[]> {
  const res = await fetch(
    `/api/projects/${projectId}/decisions/${decisionId}/history`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.history ?? [];
}

export async function createActionItemApi(
  token: string,
  projectId: number,
  payload: {
    task: string;
    owner?: string | null;
    deadline?: string | null;
    dueDateIso?: string | null;
    requirementId?: number | null;
    priority: ActionItemPriority;
    evidenceQuote?: string | null;
  }
): Promise<ProjectActionItemRecord> {
  const res = await fetch(`/api/projects/${projectId}/action-items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.actionItem;
}

export async function updateActionItemApi(
  token: string,
  projectId: number,
  actionItemId: number,
  payload: {
    task?: string;
    owner?: string | null;
    deadline?: string | null;
    dueDateIso?: string | null;
    requirementId?: number | null;
    priority?: ActionItemPriority;
    status?: ActionItemStatus;
  }
): Promise<ProjectActionItemRecord> {
  const res = await fetch(
    `/api/projects/${projectId}/action-items/${actionItemId}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorResponse(res), res.status);
  }
  const data = await res.json();
  return data.actionItem;
}

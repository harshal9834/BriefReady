import type {
  AnalysisStageId,
  ProjectBriefRecord,
  ProjectDetailRecord,
  ProjectSummaryRecord,
} from '../types/briefready.ts';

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
      status?: 'confirmed' | 'unclear' | 'missing';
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
    status?: 'confirmed' | 'unclear' | 'missing';
    category?: string;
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

  const reader = res.body?.getReader();
  if (!reader) {
    throw new ApiError('Unable to read analysis stream from server.', 500);
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let completedProject: ProjectDetailRecord | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const dataLines = frame
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim());

      if (dataLines.length === 0) continue;

      const parsed = JSON.parse(dataLines.join('\n')) as {
        type: 'stage' | 'complete' | 'error';
        stage?: AnalysisStageId;
        label?: string;
        project?: ProjectDetailRecord;
        error?: string;
        statusCode?: number;
      };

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
    }
  }

  if (!completedProject) {
    throw new ApiError('Analysis stream ended unexpectedly. Please try again.', 502);
  }

  return completedProject;
}

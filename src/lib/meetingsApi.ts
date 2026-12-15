import { ApiError, readSseJsonStream } from './apiClient.ts';
import type { ClarificationPriority } from '../types/briefready.ts';
import type {
  BriefUpdateHistoryRecord,
  GapStatus,
  IngestMeetingPayload,
  MeetingAnalysisStageId,
  MeetingDetailRecord,
  MeetingQuestionStatus,
  MeetingSourceType,
  MeetingSummaryRecord,
} from '../types/meetings.ts';
import type { MeetingSourceProviderSpec } from '../services/meetingProviders.ts';

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // ignore parse error
  }
  return `Request failed (${res.status}). Please try again.`;
}

export async function fetchMeetingProviders(
  token: string
): Promise<MeetingSourceProviderSpec[]> {
  const res = await fetch('/api/meetings/providers', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  const data = await res.json();
  return data.providers ?? [];
}

export async function updateMeetingGapApi(
  token: string,
  meetingId: number,
  gapId: number,
  status: GapStatus
): Promise<MeetingDetailRecord> {
  const res = await fetch(`/api/meetings/${meetingId}/gaps/${gapId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  const data = await res.json();
  return data.meeting;
}

export async function fetchMeetings(
  token: string,
  projectId?: number
): Promise<MeetingSummaryRecord[]> {
  const qs = projectId ? `?projectId=${projectId}` : '';
  const res = await fetch(`/api/meetings${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  const data = await res.json();
  return data.meetings ?? [];
}

export async function fetchMeetingById(
  token: string,
  meetingId: number
): Promise<MeetingDetailRecord> {
  const res = await fetch(`/api/meetings/${meetingId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  const data = await res.json();
  return data.meeting;
}

export async function uploadMeetingTranscript(
  token: string,
  input: {
    file: File;
    projectName: string;
    meetingTitle: string;
    meetingDate: string;
    projectId: number | null;
    consentConfirmed: boolean;
    sourceType?: MeetingSourceType;
  }
): Promise<{ meeting: MeetingDetailRecord; truncated: boolean }> {
  const formData = new FormData();
  formData.append('file', input.file);
  formData.append('projectName', input.projectName);
  formData.append('meetingTitle', input.meetingTitle);
  formData.append('meetingDate', input.meetingDate);
  if (input.projectId) {
    formData.append('projectId', String(input.projectId));
  }
  if (input.sourceType) {
    formData.append('sourceType', input.sourceType);
  }
  formData.append('consentConfirmed', String(input.consentConfirmed));

  const res = await fetch('/api/meetings/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  return res.json();
}

export async function ingestMeetingTranscript(
  token: string,
  payload: IngestMeetingPayload
): Promise<{
  meeting: MeetingDetailRecord;
  truncated: boolean;
  analyzed: boolean;
  analysisError?: string;
}> {
  const res = await fetch('/api/meetings/ingest', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  return res.json();
}

export async function analyzeMeetingStream(
  token: string,
  meetingId: number,
  onStage: (stage: MeetingAnalysisStageId, label: string) => void,
  forceReanalyze = true
): Promise<MeetingDetailRecord> {
  const res = await fetch(`/api/meetings/${meetingId}/analyze`, {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ forceReanalyze }),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('text/event-stream')) {
    throw new ApiError(await parseError(res), res.status);
  }

  let completed: MeetingDetailRecord | null = null;

  await readSseJsonStream<{
    type: 'stage' | 'complete' | 'error';
    stage?: MeetingAnalysisStageId;
    label?: string;
    meeting?: MeetingDetailRecord;
    error?: string;
    statusCode?: number;
  }>(res, (parsed) => {
    if (parsed.type === 'stage' && parsed.stage && parsed.label) {
      onStage(parsed.stage, parsed.label);
    } else if (parsed.type === 'error') {
      throw new ApiError(
        parsed.error || 'Meeting analysis failed.',
        parsed.statusCode || 500
      );
    } else if (parsed.type === 'complete' && parsed.meeting) {
      completed = parsed.meeting;
    }
  });

  if (!completed) {
    throw new ApiError('Meeting analysis stream closed unexpectedly.', 502);
  }
  return completed;
}

export async function updateMeetingQuestionApi(
  token: string,
  meetingId: number,
  questionId: number,
  updates: {
    question?: string;
    whyItMatters?: string;
    priority?: ClarificationPriority;
    status?: MeetingQuestionStatus;
    clientAnswer?: string | null;
  }
): Promise<MeetingDetailRecord> {
  const res = await fetch(
    `/api/meetings/${meetingId}/questions/${questionId}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  const data = await res.json();
  return data.meeting;
}

export async function deleteMeetingQuestionApi(
  token: string,
  meetingId: number,
  questionId: number
): Promise<MeetingDetailRecord> {
  const res = await fetch(
    `/api/meetings/${meetingId}/questions/${questionId}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  const data = await res.json();
  return data.meeting;
}

export async function deleteMeetingApi(
  token: string,
  meetingId: number
): Promise<void> {
  const res = await fetch(`/api/meetings/${meetingId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
}

export async function applyMeetingUpdatesApi(
  token: string,
  meetingId: number,
  payload: {
    projectId: number;
    selectedRequirementIds: number[];
    selectedGapIds: number[];
    selectedQuestionIds: number[];
  }
): Promise<{
  meeting: MeetingDetailRecord;
  historyEntry: BriefUpdateHistoryRecord;
}> {
  const res = await fetch(`/api/meetings/${meetingId}/apply-updates`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  return res.json();
}

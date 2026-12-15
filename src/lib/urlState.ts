import type { ClarificationPriority, RequirementStatus } from '../types/briefready.ts';
import type { GapStatus, MeetingRequirementClassification } from '../types/meetings.ts';

export type WorkspaceView =
  | 'analysis'
  | 'brief'
  | 'clarifications'
  | 'meetings'
  | 'knowledge';
export type MeetingReqTabId = MeetingRequirementClassification | 'action_items';

export interface AppUrlState {
  mode: 'landing' | 'workspace';
  view: WorkspaceView;
  projectId: number | null;
  invalidProjectId: string | null;
  meetingId: number | null;
  invalidMeetingId: string | null;
  reqStatus: RequirementStatus;
  reqCategory: string;
  cPriority: 'all' | ClarificationPriority;
  cState: 'all' | 'open' | 'resolved';
  mTab: MeetingReqTabId;
  mGapStatus: 'all' | GapStatus;
}

const VALID_VIEWS = new Set<WorkspaceView>([
  'analysis',
  'brief',
  'clarifications',
  'meetings',
  'knowledge',
]);

const VALID_REQ_STATUSES = new Set<RequirementStatus>([
  'confirmed',
  'unclear',
  'missing',
  'conflicting',
  'duplicate',
  'proposed',
  'rejected',
  'approved',
]);

const VALID_PRIORITIES = new Set<ClarificationPriority>([
  'critical',
  'important',
  'optional',
]);

const VALID_CLAR_STATES = new Set(['open', 'resolved']);

const VALID_MEETING_TABS = new Set<MeetingReqTabId>([
  'confirmed',
  'discussed_not_finalized',
  'missing',
  'unclear',
  'conflicting',
  'action_items',
]);

const VALID_GAP_STATUSES = new Set<GapStatus>(['open', 'applied', 'dismissed']);

function parsePositiveId(raw: string | null): {
  id: number | null;
  invalid: string | null;
} {
  if (raw === null || raw.trim() === '') {
    return { id: null, invalid: null };
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { id: null, invalid: trimmed };
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return { id: null, invalid: trimmed };
  }
  return { id: num, invalid: null };
}

export function parseAppUrl(pathname: string, search: string): AppUrlState {
  const params = new URLSearchParams(search);
  const rawView = params.get('view') as WorkspaceView | null;
  const hasWorkspaceRoute =
    pathname.startsWith('/workspace') ||
    params.has('view') ||
    params.has('projectId') ||
    params.has('meetingId');

  const view: WorkspaceView =
    rawView && VALID_VIEWS.has(rawView) ? rawView : 'analysis';

  const projParsed = parsePositiveId(params.get('projectId'));
  const meetParsed = parsePositiveId(params.get('meetingId'));

  const rawReqStatus = params.get('reqStatus') as RequirementStatus | null;
  const reqStatus: RequirementStatus =
    rawReqStatus && VALID_REQ_STATUSES.has(rawReqStatus)
      ? rawReqStatus
      : 'confirmed';

  const reqCategory = params.get('reqCategory')?.trim() || 'All';

  const rawCPriority = params.get('cPriority') as ClarificationPriority | null;
  const cPriority: 'all' | ClarificationPriority =
    rawCPriority && VALID_PRIORITIES.has(rawCPriority) ? rawCPriority : 'all';

  const rawCState = params.get('cState');
  const cState: 'all' | 'open' | 'resolved' =
    rawCState && VALID_CLAR_STATES.has(rawCState)
      ? (rawCState as 'open' | 'resolved')
      : 'all';

  const rawMTab = params.get('mTab') as MeetingReqTabId | null;
  const mTab: MeetingReqTabId =
    rawMTab && VALID_MEETING_TABS.has(rawMTab) ? rawMTab : 'confirmed';

  const rawMGapStatus = params.get('mGapStatus') as GapStatus | null;
  const mGapStatus: 'all' | GapStatus =
    rawMGapStatus && VALID_GAP_STATUSES.has(rawMGapStatus)
      ? rawMGapStatus
      : 'all';

  return {
    mode: hasWorkspaceRoute ? 'workspace' : 'landing',
    view,
    projectId: projParsed.id,
    invalidProjectId: projParsed.invalid,
    meetingId: meetParsed.id,
    invalidMeetingId: meetParsed.invalid,
    reqStatus,
    reqCategory,
    cPriority,
    cState,
    mTab,
    mGapStatus,
  };
}

export function buildAppUrl(state: AppUrlState): string {
  if (state.mode === 'landing') {
    return '/';
  }

  const params = new URLSearchParams();
  params.set('view', state.view);

  if (state.projectId) {
    params.set('projectId', String(state.projectId));
  }

  if (state.view === 'analysis' && state.projectId) {
    if (state.reqStatus !== 'confirmed') {
      params.set('reqStatus', state.reqStatus);
    }
    if (state.reqCategory && state.reqCategory !== 'All') {
      params.set('reqCategory', state.reqCategory);
    }
  } else if (state.view === 'clarifications' && state.projectId) {
    if (state.cPriority !== 'all') {
      params.set('cPriority', state.cPriority);
    }
    if (state.cState !== 'all') {
      params.set('cState', state.cState);
    }
  } else if (state.view === 'meetings') {
    if (state.meetingId) {
      params.set('meetingId', String(state.meetingId));
    }
    if (state.mTab !== 'confirmed') {
      params.set('mTab', state.mTab);
    }
    if (state.mGapStatus !== 'all') {
      params.set('mGapStatus', state.mGapStatus);
    }
  }

  const qs = params.toString();
  return qs ? `/workspace?${qs}` : '/workspace';
}

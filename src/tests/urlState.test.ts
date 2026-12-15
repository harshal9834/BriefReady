import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAppUrl, parseAppUrl } from '../lib/urlState.ts';

test('parseAppUrl handles root landing route vs workspace deep links', () => {
  const root = parseAppUrl('/', '');
  assert.equal(root.mode, 'landing');
  assert.equal(root.view, 'analysis');
  assert.equal(root.projectId, null);

  const deepLink = parseAppUrl('/workspace', '?view=brief&projectId=42');
  assert.equal(deepLink.mode, 'workspace');
  assert.equal(deepLink.view, 'brief');
  assert.equal(deepLink.projectId, 42);
  assert.equal(deepLink.invalidProjectId, null);
});

test('parseAppUrl preserves requirement, clarification, and meeting filters across refreshes', () => {
  const analysisUrl = parseAppUrl(
    '/workspace',
    '?view=analysis&projectId=7&reqStatus=unclear&reqCategory=Authentication'
  );
  assert.equal(analysisUrl.reqStatus, 'unclear');
  assert.equal(analysisUrl.reqCategory, 'Authentication');

  const clarUrl = parseAppUrl(
    '/workspace',
    '?view=clarifications&projectId=7&cPriority=critical&cState=open'
  );
  assert.equal(clarUrl.cPriority, 'critical');
  assert.equal(clarUrl.cState, 'open');

  const meetingUrl = parseAppUrl(
    '/workspace',
    '?view=meetings&meetingId=15&mTab=conflicting&mGapStatus=dismissed'
  );
  assert.equal(meetingUrl.meetingId, 15);
  assert.equal(meetingUrl.mTab, 'conflicting');
  assert.equal(meetingUrl.mGapStatus, 'dismissed');
});

test('parseAppUrl detects invalid project and meeting IDs without crashing', () => {
  const badProject = parseAppUrl('/workspace', '?view=analysis&projectId=abc');
  assert.equal(badProject.projectId, null);
  assert.equal(badProject.invalidProjectId, 'abc');

  const zeroProject = parseAppUrl('/workspace', '?view=analysis&projectId=0');
  assert.equal(zeroProject.projectId, null);
  assert.equal(zeroProject.invalidProjectId, '0');

  const badMeeting = parseAppUrl('/workspace', '?view=meetings&meetingId=-5');
  assert.equal(badMeeting.meetingId, null);
  assert.equal(badMeeting.invalidMeetingId, '-5');
});

test('buildAppUrl round-trips state and strips obsolete parameters across view switches', () => {
  const initial = parseAppUrl(
    '/workspace',
    '?view=analysis&projectId=12&reqStatus=missing&reqCategory=Payments'
  );
  assert.equal(
    buildAppUrl(initial),
    '/workspace?view=analysis&projectId=12&reqStatus=missing&reqCategory=Payments'
  );

  // Switching to clarifications should omit analysis-only filters
  const switched = buildAppUrl({
    ...initial,
    view: 'clarifications',
    cPriority: 'important',
    cState: 'resolved',
  });
  assert.equal(
    switched,
    '/workspace?view=clarifications&projectId=12&cPriority=important&cState=resolved'
  );

  // Landing mode always builds '/'
  assert.equal(buildAppUrl({ ...initial, mode: 'landing' }), '/');
});

import type { MeetingSourceType } from '../types/meetings.ts';

export interface MeetingSourceProviderSpec {
  id: MeetingSourceType;
  name: string;
  availability: 'active' | 'planned';
  authMechanism: string;
  consentRequirement: string;
  description: string;
}

/**
 * Modular provider registry for Meeting Intelligence ingestion.
 * Supports file uploads, official Google Meet & Google Drive OAuth sync,
 * and the BriefReady Chrome Extension (Manifest V3) with explicit participant consent.
 */
export const MEETING_SOURCE_PROVIDERS: MeetingSourceProviderSpec[] = [
  {
    id: 'transcript_upload',
    name: 'Transcript Upload (TXT, DOCX, PDF)',
    availability: 'active',
    authMechanism: 'Authenticated BriefReady workspace session',
    consentRequirement: 'Explicit uploader confirmation of participant consent',
    description:
      'Upload post-meeting transcripts in TXT, DOCX, or PDF format for evidence-backed requirement extraction and gap detection.',
  },
  {
    id: 'google_meet',
    name: 'Google Meet & Google Drive Sync',
    availability: 'active',
    authMechanism: 'Google Workspace OAuth (meetings.space.readonly & drive.readonly)',
    consentRequirement: 'Host transcription enabled with Google Meet participant notice and explicit import consent',
    description:
      'Import authorized Google Meet transcripts and Google Drive meeting documents directly into BriefReady for gap detection.',
  },
  {
    id: 'chrome_extension',
    name: 'BriefReady Chrome Extension (Side Panel)',
    availability: 'active',
    authMechanism: 'Authenticated BriefReady Bearer token via POST /api/meetings/ingest',
    consentRequirement: 'Mandatory participant consent checkbox before starting caption capture on Meet, Zoom Web, or Teams Web',
    description:
      'Load unpacked in Chrome to view open project brief requirements beside your call and send consented captions or meeting notes straight to BriefReady.',
  },
  {
    id: 'zoom',
    name: 'Zoom Cloud Transcripts API',
    availability: 'planned',
    authMechanism: 'Zoom OAuth App with cloud recording transcript permissions',
    consentRequirement: 'Zoom recording disclaimer and explicit participant consent',
    description:
      'Direct Zoom cloud transcript sync is planned; Zoom Web calls are currently supported via the BriefReady Chrome Extension or file upload.',
  },
  {
    id: 'microsoft_teams',
    name: 'Microsoft Teams Graph API',
    availability: 'planned',
    authMechanism: 'Microsoft Entra ID OAuth with OnlineMeetingTranscript.Read',
    consentRequirement: 'Tenant admin approval and Teams meeting transcription notice',
    description:
      'Direct Microsoft Graph transcript sync is planned; Teams Web calls are currently supported via the BriefReady Chrome Extension or file upload.',
  },
];

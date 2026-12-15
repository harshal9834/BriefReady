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
 * Supports manual file uploads (TXT, DOCX, PDF) and the BriefReady Chrome Extension (Manifest V3)
 * with explicit participant consent.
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
    id: 'chrome_extension',
    name: 'BriefReady Chrome Extension (Side Panel)',
    availability: 'active',
    authMechanism: 'Authenticated BriefReady Bearer token via Chrome Extension sync',
    consentRequirement: 'Mandatory participant consent checkbox before starting caption capture on Meet, Zoom Web, or Teams Web',
    description:
      'Load unpacked in Chrome to capture consented live captions or meeting notes from Google Meet, Zoom Web, and Teams Web straight into BriefReady.',
  },
];

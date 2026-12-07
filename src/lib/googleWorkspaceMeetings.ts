import type {
  GoogleDriveFileItem,
  GoogleMeetConferenceItem,
} from '../types/meetings.ts';

export class WorkspaceApiError extends Error {
  public readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
  }
}

const DRIVE_MIME_DOC = 'application/vnd.google-apps.document';
const DRIVE_MIME_TXT = 'text/plain';
const DRIVE_MIME_PDF = 'application/pdf';
const DRIVE_MIME_DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const MAX_DRIVE_DOWNLOAD_BYTES = 5 * 1024 * 1024;

function escapeDriveQueryValue(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseGoogleError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const msg = body?.error?.message;
    if (typeof msg === 'string' && msg.trim()) {
      return msg;
    }
  } catch {
    // ignore parse failure
  }
  return `Google API request failed (${res.status}).`;
}

function formatOffsetTimestamp(isoOrOffset?: string): string {
  if (!isoOrOffset) return '';
  const d = new Date(isoOrOffset);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(11, 19);
  }
  return isoOrOffset;
}

/**
 * Lists recent Google Meet conference records via the official Meet v2 REST API
 * and checks each conference for attached Google Meet transcripts / Google Docs.
 */
export async function listGoogleMeetConferences(
  accessToken: string
): Promise<GoogleMeetConferenceItem[]> {
  const res = await fetch(
    'https://meet.googleapis.com/v2/conferenceRecords?pageSize=12',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (!res.ok) {
    const detail = await parseGoogleError(res);
    throw new WorkspaceApiError(detail, res.status);
  }

  const data = (await res.json()) as {
    conferenceRecords?: Array<{
      name?: string;
      startTime?: string;
      endTime?: string;
      space?: string;
    }>;
  };

  const records = (data.conferenceRecords ?? []).slice(0, 10);
  if (records.length === 0) return [];

  const enriched = await Promise.all(
    records.map(async (record): Promise<GoogleMeetConferenceItem> => {
      const name = record.name ?? '';
      const spaceId = (record.space ?? name).split('/').pop() || 'Google Meet';
      let transcriptName: string | null = null;
      let transcriptState: string | null = null;
      let googleDocId: string | null = null;
      let googleDocExportUri: string | null = null;

      if (name) {
        try {
          const tRes = await fetch(
            `https://meet.googleapis.com/v2/${name}/transcripts?pageSize=5`,
            {
              headers: {
                Authorization: `Bearer ${accessToken}`,
                Accept: 'application/json',
              },
            }
          );
          if (tRes.ok) {
            const tData = (await tRes.json()) as {
              transcripts?: Array<{
                name?: string;
                state?: string;
                docsDestination?: {
                  document?: string;
                  exportUri?: string;
                };
              }>;
            };
            const first = tData.transcripts?.[0];
            if (first) {
              transcriptName = first.name ?? null;
              transcriptState = first.state ?? null;
              googleDocId = first.docsDestination?.document ?? null;
              googleDocExportUri = first.docsDestination?.exportUri ?? null;
            }
          }
        } catch {
          // Conference has no accessible transcripts; keep metadata visible
        }
      }

      return {
        conferenceRecordName: name,
        meetingCode: spaceId,
        startTime: record.startTime ?? new Date().toISOString(),
        endTime: record.endTime ?? null,
        transcriptName,
        transcriptState,
        googleDocId,
        googleDocExportUri,
      };
    })
  );

  return enriched;
}

/**
 * Fetches readable transcript text for a selected Google Meet conference.
 * Prefers Meet transcript entries (with speaker & timestamp) and falls back to
 * exporting the associated Google Doc as plain text via Drive v3.
 */
export async function fetchGoogleMeetTranscriptText(
  accessToken: string,
  conference: GoogleMeetConferenceItem
): Promise<{ text: string; filename: string }> {
  // Strategy 1: Export attached Google Doc via Drive API if available
  if (conference.googleDocId) {
    const exportRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        conference.googleDocId
      )}/export?mimeType=text%2Fplain`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (exportRes.ok) {
      const docText = (await exportRes.text()).trim();
      if (docText.length >= 30) {
        return {
          text: docText,
          filename: `google-meet-${conference.meetingCode}.txt`,
        };
      }
    }
  }

  // Strategy 2: Fetch structured transcript entries directly from Meet v2 API
  if (conference.transcriptName) {
    const participantMap = new Map<string, string>();
    try {
      const pRes = await fetch(
        `https://meet.googleapis.com/v2/${conference.conferenceRecordName}/participants?pageSize=50`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        }
      );
      if (pRes.ok) {
        const pData = (await pRes.json()) as {
          participants?: Array<{
            name?: string;
            signedinUser?: { displayName?: string };
            anonymousUser?: { displayName?: string };
            phoneUser?: { displayName?: string };
          }>;
        };
        for (const p of pData.participants ?? []) {
          const displayName =
            p.signedinUser?.displayName ||
            p.anonymousUser?.displayName ||
            p.phoneUser?.displayName;
          if (p.name && displayName) {
            participantMap.set(p.name, displayName);
          }
        }
      }
    } catch {
      // Optional speaker name enrichment; continue without failing
    }

    const entriesRes = await fetch(
      `https://meet.googleapis.com/v2/${conference.transcriptName}/entries?pageSize=250`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      }
    );

    if (!entriesRes.ok) {
      throw new WorkspaceApiError(
        await parseGoogleError(entriesRes),
        entriesRes.status
      );
    }

    const entriesData = (await entriesRes.json()) as {
      transcriptEntries?: Array<{
        participant?: string;
        text?: string;
        startTime?: string;
      }>;
    };

    const lines = (entriesData.transcriptEntries ?? [])
      .filter((entry) => typeof entry.text === 'string' && entry.text.trim())
      .map((entry) => {
        const speaker =
          (entry.participant && participantMap.get(entry.participant)) ||
          'Participant';
        const ts = formatOffsetTimestamp(entry.startTime);
        return ts
          ? `[${ts}] ${speaker}: ${entry.text!.trim()}`
          : `${speaker}: ${entry.text!.trim()}`;
      });

    const joined = lines.join('\n').trim();
    if (joined.length >= 30) {
      return {
        text: joined,
        filename: `google-meet-${conference.meetingCode}.txt`,
      };
    }
  }

  throw new WorkspaceApiError(
    'No readable transcript content was found for this Google Meet session. Verify Google Meet transcription was enabled or import the transcript file from Google Drive.',
    404
  );
}

/**
 * Lists Google Docs, TXT, DOCX, and PDF files in Google Drive so users can
 * import Google Meet transcript Docs or saved meeting transcripts directly.
 */
export async function listGoogleDriveTranscriptFiles(
  accessToken: string,
  searchQuery = ''
): Promise<GoogleDriveFileItem[]> {
  const mimeFilter = [
    `mimeType = '${DRIVE_MIME_DOC}'`,
    `mimeType = '${DRIVE_MIME_TXT}'`,
    `mimeType = '${DRIVE_MIME_PDF}'`,
    `mimeType = '${DRIVE_MIME_DOCX}'`,
  ].join(' or ');

  const trimmed = searchQuery.trim();
  const queryParts = [`trashed = false`, `(${mimeFilter})`];
  if (trimmed) {
    queryParts.push(`name contains '${escapeDriveQueryValue(trimmed)}'`);
  }

  const params = new URLSearchParams({
    q: queryParts.join(' and '),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (!res.ok) {
    throw new WorkspaceApiError(await parseGoogleError(res), res.status);
  }

  const data = (await res.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
    }>;
  };

  return (data.files ?? [])
    .filter((f) => Boolean(f.id && f.name))
    .map((f) => ({
      id: f.id!,
      name: f.name!,
      mimeType: f.mimeType ?? DRIVE_MIME_TXT,
      modifiedTime: f.modifiedTime ?? new Date().toISOString(),
      size: f.size ? Number(f.size) : null,
      webViewLink: f.webViewLink ?? null,
    }));
}

export type DownloadedDriveTranscript =
  | {
      kind: 'text';
      text: string;
      filename: string;
      fileType: 'google_doc' | 'txt';
    }
  | {
      kind: 'file';
      file: File;
    };

/**
 * Exports Google Docs as plain text or downloads binary TXT/DOCX/PDF files
 * from Google Drive so they can flow through BriefReady's transcript parser.
 */
export async function downloadGoogleDriveTranscript(
  accessToken: string,
  item: GoogleDriveFileItem
): Promise<DownloadedDriveTranscript> {
  if (item.mimeType === DRIVE_MIME_DOC) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        item.id
      )}/export?mimeType=text%2Fplain`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) {
      throw new WorkspaceApiError(await parseGoogleError(res), res.status);
    }
    const text = (await res.text()).trim();
    if (text.length < 30) {
      throw new WorkspaceApiError(
        'This Google Doc contains fewer than 30 characters of text.',
        400
      );
    }
    return {
      kind: 'text',
      text,
      filename: item.name.endsWith('.txt') ? item.name : `${item.name}.txt`,
      fileType: 'google_doc',
    };
  }

  if (item.size && item.size > MAX_DRIVE_DOWNLOAD_BYTES) {
    throw new WorkspaceApiError(
      'Selected Google Drive file exceeds the 5 MB transcript limit.',
      413
    );
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      item.id
    )}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new WorkspaceApiError(await parseGoogleError(res), res.status);
  }

  const blob = await res.blob();
  if (blob.size > MAX_DRIVE_DOWNLOAD_BYTES) {
    throw new WorkspaceApiError(
      'Downloaded Google Drive file exceeds the 5 MB transcript limit.',
      413
    );
  }

  let filename = item.name;
  if (
    item.mimeType === DRIVE_MIME_PDF &&
    !filename.toLowerCase().endsWith('.pdf')
  ) {
    filename = `${filename}.pdf`;
  } else if (
    item.mimeType === DRIVE_MIME_DOCX &&
    !filename.toLowerCase().endsWith('.docx')
  ) {
    filename = `${filename}.docx`;
  } else if (
    item.mimeType === DRIVE_MIME_TXT &&
    !filename.toLowerCase().endsWith('.txt')
  ) {
    filename = `${filename}.txt`;
  }

  return {
    kind: 'file',
    file: new File([blob], filename, { type: item.mimeType }),
  };
}

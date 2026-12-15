import { buildDedupKey, normalizeForHash } from '../lib/dedup.ts';
import type {
  CaptionSegmentStatus,
  MeetingSourceType,
} from '../types/meetings.ts';

export interface IncomingCaptionInput {
  captionId: string;
  platform: MeetingSourceType;
  speakerId?: string | null;
  speakerName?: string | null;
  text: string;
  timestamp?: string | null;
  capturedAt?: string;
  sequenceNumber: number;
  captureStatus: CaptionSegmentStatus;
  sourceMetadata?: Record<string, unknown>;
}

export interface StoredCaptionLike {
  id?: number;
  captionId: string;
  dedupKey: string;
  platform: string;
  speakerId: string | null;
  speakerName: string | null;
  text: string;
  timestamp: string | null;
  sequenceNumber: number;
  captureStatus: string;
}

export interface ReconciledCaptionBatch {
  toInsert: Array<
    IncomingCaptionInput & {
      dedupKey: string;
      cleanText: string;
      cleanSpeakerName: string | null;
    }
  >;
  toUpdate: Array<
    IncomingCaptionInput & {
      dedupKey: string;
      cleanText: string;
      cleanSpeakerName: string | null;
    }
  >;
  acceptedCaptionIds: string[];
  alreadyExistingCaptionIds: string[];
  rejectedCaptions: Array<{ captionId: string; reason: string }>;
}

export function cleanCaptionText(raw: string): string {
  return String(raw || '')
    .replace(/\u200B/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCaptionDedupKey(
  speakerName: string | null | undefined,
  text: string,
  captionId: string
): string {
  return buildDedupKey(speakerName || 'unknown', normalizeForHash(text), captionId);
}

/**
 * Reconciles an incoming batch of captions against existing persisted captions for a meeting.
 * - Guarantees idempotency on retries & concurrent batch submissions.
 * - Allows revisions on the same captionId (e.g. interim -> final or expanded text).
 * - Deduplicates immediate DOM re-render echoes while preserving genuine later repeats.
 * - Never merges different speakers' captions.
 */
export function reconcileCaptionBatch(
  existingCaptions: StoredCaptionLike[],
  incomingCaptions: IncomingCaptionInput[]
): ReconciledCaptionBatch {
  const byCaptionId = new Map<string, StoredCaptionLike>();
  for (const existing of existingCaptions) {
    byCaptionId.set(existing.captionId, existing);
  }

  // Track recent segments per speaker to catch immediate re-render echoes with different captionIds
  const recentBySpeaker = new Map<string, { normText: string; seq: number }[]>();
  for (const existing of existingCaptions) {
    const spkKey = (existing.speakerName || existing.speakerId || 'unknown')
      .trim()
      .toLowerCase();
    const arr = recentBySpeaker.get(spkKey) || [];
    arr.push({
      normText: normalizeForHash(existing.text).toLowerCase(),
      seq: existing.sequenceNumber,
    });
    if (arr.length > 5) arr.shift();
    recentBySpeaker.set(spkKey, arr);
  }

  const toInsert: ReconciledCaptionBatch['toInsert'] = [];
  const toUpdate: ReconciledCaptionBatch['toUpdate'] = [];
  const acceptedCaptionIds: string[] = [];
  const alreadyExistingCaptionIds: string[] = [];
  const rejectedCaptions: Array<{ captionId: string; reason: string }> = [];

  const sortedIncoming = [...incomingCaptions].sort(
    (a, b) => a.sequenceNumber - b.sequenceNumber
  );

  for (const item of sortedIncoming) {
    const cleanText = cleanCaptionText(item.text);
    if (!cleanText) {
      rejectedCaptions.push({
        captionId: item.captionId,
        reason: 'Caption text is empty after normalization.',
      });
      continue;
    }

    const cleanSpeakerName = item.speakerName
      ? cleanCaptionText(item.speakerName).slice(0, 120)
      : null;
    const normIncoming = normalizeForHash(cleanText).toLowerCase();
    const dedupKey = buildCaptionDedupKey(
      cleanSpeakerName,
      cleanText,
      item.captionId
    );

    const existing = byCaptionId.get(item.captionId);
    if (existing) {
      const normExisting = normalizeForHash(existing.text).toLowerCase();
      const speakerChanged =
        cleanSpeakerName &&
        existing.speakerName &&
        cleanSpeakerName !== existing.speakerName;

      // Never overwrite a different speaker or finalized identical text
      if (speakerChanged) {
        alreadyExistingCaptionIds.push(item.captionId);
        continue;
      }

      const shouldUpgradeRevision =
        normIncoming !== normExisting &&
        (existing.captureStatus !== 'final' ||
          cleanText.length > existing.text.length);

      if (shouldUpgradeRevision) {
        const updatedRecord = {
          ...item,
          dedupKey,
          cleanText,
          cleanSpeakerName: cleanSpeakerName ?? existing.speakerName,
        };
        toUpdate.push(updatedRecord);
        acceptedCaptionIds.push(item.captionId);
        byCaptionId.set(item.captionId, {
          ...existing,
          text: cleanText,
          speakerName: cleanSpeakerName ?? existing.speakerName,
          captureStatus: item.captureStatus,
          dedupKey,
        });
      } else {
        alreadyExistingCaptionIds.push(item.captionId);
      }
      continue;
    }

    // Immediate adjacent echo guard: same speaker + identical normalized text within 2 sequence numbers
    const spkKey = (cleanSpeakerName || item.speakerId || 'unknown')
      .trim()
      .toLowerCase();
    const recentList = recentBySpeaker.get(spkKey) || [];
    const isImmediateEcho = recentList.some(
      (r) =>
        r.normText === normIncoming &&
        Math.abs(item.sequenceNumber - r.seq) <= 2
    );

    if (isImmediateEcho) {
      alreadyExistingCaptionIds.push(item.captionId);
      continue;
    }

    const insertRecord = {
      ...item,
      dedupKey,
      cleanText,
      cleanSpeakerName,
    };
    toInsert.push(insertRecord);
    acceptedCaptionIds.push(item.captionId);

    byCaptionId.set(item.captionId, {
      captionId: item.captionId,
      dedupKey,
      platform: item.platform,
      speakerId: item.speakerId ?? null,
      speakerName: cleanSpeakerName,
      text: cleanText,
      timestamp: item.timestamp ?? null,
      sequenceNumber: item.sequenceNumber,
      captureStatus: item.captureStatus,
    });

    recentList.push({ normText: normIncoming, seq: item.sequenceNumber });
    if (recentList.length > 5) recentList.shift();
    recentBySpeaker.set(spkKey, recentList);
  }

  return {
    toInsert,
    toUpdate,
    acceptedCaptionIds,
    alreadyExistingCaptionIds,
    rejectedCaptions,
  };
}

export function assembleTranscriptFromCaptions(
  captions: Array<{
    sequenceNumber: number;
    timestamp: string | null;
    speakerName: string | null;
    text: string;
  }>
): { extractedText: string; wordCount: number; fileSizeBytes: number } {
  const ordered = [...captions].sort(
    (a, b) => a.sequenceNumber - b.sequenceNumber
  );

  const lines = ordered.map((cap) => {
    const ts = cap.timestamp ? `[${cap.timestamp}] ` : '';
    const spk = cap.speakerName ? `${cap.speakerName}: ` : '';
    return `${ts}${spk}${cap.text}`;
  });

  const extractedText = lines.join('\n').trim();
  const wordCount = extractedText
    ? extractedText.split(/\s+/).filter(Boolean).length
    : 0;
  const fileSizeBytes = Buffer.byteLength(extractedText, 'utf8');

  return {
    extractedText,
    wordCount,
    fileSizeBytes,
  };
}

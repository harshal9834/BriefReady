import path from 'path';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import type { MeetingFileType } from '../types/meetings.ts';

export const MAX_TRANSCRIPT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_STORED_TRANSCRIPT_CHARS = 80000;
export const MIN_TRANSCRIPT_CHARS = 30;

export class TranscriptParseError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'TranscriptParseError';
    this.statusCode = statusCode;
  }
}

export interface ParsedTranscriptResult {
  fileType: MeetingFileType;
  extractedText: string;
  wordCount: number;
  truncated: boolean;
}

export function detectAllowedFileType(
  originalFilename: string,
  buffer: Buffer
): MeetingFileType {
  const ext = path.extname(originalFilename || '').toLowerCase();

  if (ext === '.pdf') {
    // PDF magic bytes: "%PDF-"
    const header = buffer.subarray(0, 5).toString('ascii');
    if (!header.startsWith('%PDF-')) {
      throw new TranscriptParseError(
        'The uploaded .pdf file does not appear to be a valid PDF document.'
      );
    }
    return 'pdf';
  }

  if (ext === '.docx') {
    // DOCX is an OpenXML ZIP archive starting with PK\x03\x04
    if (
      buffer.length < 4 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b ||
      buffer[2] !== 0x03 ||
      buffer[3] !== 0x04
    ) {
      throw new TranscriptParseError(
        'The uploaded .docx file does not appear to be a valid Word document.'
      );
    }
    return 'docx';
  }

  if (ext === '.txt') {
    // Reject binary files disguised as .txt (check for NUL bytes)
    if (buffer.includes(0x00)) {
      throw new TranscriptParseError(
        'The uploaded .txt file contains binary data and cannot be read as a plain-text transcript.'
      );
    }
    return 'txt';
  }

  throw new TranscriptParseError(
    'Unsupported file type. Please upload a .txt, .docx, or .pdf meeting transcript.'
  );
}

export function normalizeTranscriptText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function parseTranscriptBuffer(
  originalFilename: string,
  buffer: Buffer
): Promise<ParsedTranscriptResult> {
  if (!buffer || buffer.length === 0) {
    throw new TranscriptParseError('The uploaded transcript file is empty.');
  }

  if (buffer.length > MAX_TRANSCRIPT_FILE_BYTES) {
    throw new TranscriptParseError(
      'Transcript file exceeds the 5 MB limit. Please upload a smaller file.',
      413
    );
  }

  const fileType = detectAllowedFileType(originalFilename, buffer);
  let rawText = '';

  try {
    if (fileType === 'txt') {
      rawText = buffer.toString('utf8');
    } else if (fileType === 'docx') {
      const result = await mammoth.extractRawText({ buffer });
      rawText = result.value || '';
    } else if (fileType === 'pdf') {
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const { text } = await extractText(pdf, { mergePages: true });
      rawText = text || '';
    }
  } catch (err) {
    console.error(`Transcript extraction failed for ${fileType}:`, err);
    throw new TranscriptParseError(
      `Unable to extract readable text from this ${fileType.toUpperCase()} file. Verify the document is not password-protected or corrupted.`
    );
  }

  const cleaned = normalizeTranscriptText(rawText);
  if (cleaned.length < MIN_TRANSCRIPT_CHARS) {
    throw new TranscriptParseError(
      'The extracted transcript is too short (fewer than 30 characters). Please upload a complete meeting transcript.'
    );
  }

  const truncated = cleaned.length > MAX_STORED_TRANSCRIPT_CHARS;
  const finalText = truncated
    ? cleaned.slice(0, MAX_STORED_TRANSCRIPT_CHARS)
    : cleaned;

  const wordCount = finalText
    .split(/\s+/)
    .filter((token) => token.length > 0).length;

  return {
    fileType,
    extractedText: finalText,
    wordCount,
    truncated,
  };
}

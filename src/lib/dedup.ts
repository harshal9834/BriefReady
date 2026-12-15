import crypto from 'node:crypto';

export function normalizeForHash(input: string): string {
  return input.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
}

export function computeContentHash(input: string): string {
  return crypto
    .createHash('sha256')
    .update(normalizeForHash(input), 'utf8')
    .digest('hex');
}

export function computeScopedTranscriptHash(
  projectId: number | null,
  extractedText: string
): string {
  const scope = projectId ? `project:${projectId}` : 'standalone';
  return crypto
    .createHash('sha256')
    .update(`${scope}::${normalizeForHash(extractedText)}`, 'utf8')
    .digest('hex');
}

export function buildDedupKey(
  ...parts: Array<string | null | undefined>
): string {
  const normalized = parts
    .map((part) => (part ?? '').trim().toLowerCase().replace(/\s+/g, ' '))
    .join('::');

  if (normalized.length <= 240) {
    return normalized;
  }

  return `sha256:${crypto.createHash('sha256').update(normalized, 'utf8').digest('hex')}`;
}

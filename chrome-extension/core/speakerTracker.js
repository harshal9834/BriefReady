// BriefReady Meeting Companion — Speaker Identification & Neutral Labeling (Phase 2)
// Never infers speaker identity from appearance/voice; assigns neutral "Unknown Speaker N" labels
// when speaker metadata is absent or ambiguous.

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { cleanText } = ns.constants;

  const GENERIC_PLACEHOLDERS = new Set([
    '',
    'participant',
    'speaker',
    'unknown',
    'unknown speaker',
    'someone',
    'guest',
    'you (unidentified)',
  ]);

  function normalizeSpeakerName(raw) {
    const cleaned = cleanText(raw)
      .replace(/[:\-–—]+$/, '')
      .trim()
      .slice(0, 80);
    if (!cleaned) return null;
    if (GENERIC_PLACEHOLDERS.has(cleaned.toLowerCase())) {
      return null;
    }
    return cleaned;
  }

  function createSpeakerTracker() {
    let unknownCounter = 0;
    const slotToUnknownLabel = new Map(); // slotKey -> "Unknown Speaker N"
    const nameToSpeakerId = new Map(); // normalizedName -> stable speakerId
    let knownCounter = 0;

    function resolveSpeaker(input) {
      const rawName = input?.speakerName ?? input?.speaker ?? null;
      const rawId = input?.speakerId ? cleanText(input.speakerId).slice(0, 80) : null;
      const slotKey = input?.slotKey ? cleanText(input.slotKey) : null;
      const metadata =
        input?.sourceMetadata && typeof input.sourceMetadata === 'object'
          ? { ...input.sourceMetadata }
          : {};

      const normalizedName = normalizeSpeakerName(rawName);
      if (normalizedName) {
        const lower = normalizedName.toLowerCase();
        let speakerId = rawId || nameToSpeakerId.get(lower);
        if (!speakerId) {
          knownCounter += 1;
          speakerId = `spk-${knownCounter}`;
          nameToSpeakerId.set(lower, speakerId);
        }
        return {
          speakerId,
          speakerName: normalizedName,
          speakerKey: `named:${lower}`,
          isIdentified: true,
          sourceMetadata: metadata,
        };
      }

      // Speaker name unavailable: assign a stable neutral label per DOM slot/speakerId
      // or allocate a new Unknown Speaker N so different unknown turns aren't wrongly merged.
      const unknownLookupKey = rawId || slotKey || null;
      let label = unknownLookupKey ? slotToUnknownLabel.get(unknownLookupKey) : null;
      if (!label) {
        unknownCounter += 1;
        label = `Unknown Speaker ${unknownCounter}`;
        if (unknownLookupKey) {
          slotToUnknownLabel.set(unknownLookupKey, label);
        }
      }

      const assignedId = rawId || `unknown-${label.toLowerCase().replace(/\s+/g, '-')}`;
      return {
        speakerId: assignedId,
        speakerName: label,
        speakerKey: `unknown:${assignedId}`,
        isIdentified: false,
        sourceMetadata: metadata,
      };
    }

    function reset() {
      unknownCounter = 0;
      knownCounter = 0;
      slotToUnknownLabel.clear();
      nameToSpeakerId.clear();
    }

    return {
      resolveSpeaker,
      reset,
    };
  }

  ns.speakerTracker = {
    normalizeSpeakerName,
    createSpeakerTracker,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

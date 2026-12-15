import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  briefs,
  briefUpdateHistory,
  clarificationQuestions,
  meetingActionItems,
  meetingAnalyses,
  meetingCaptions,
  meetingClarificationQuestions,
  meetingRequirements,
  meetings,
  meetingTranscripts,
  projects,
  requirementGaps,
  requirements,
} from './schema.ts';
import { evaluateProjectReadiness } from '../services/requirementService.ts';
import { isNonFunctionalCategory } from '../services/briefService.ts';
import { resolveActionItemDeadline } from '../services/projectKnowledgeService.ts';
import { syncProjectKnowledge } from './knowledgeRepo.ts';
import type { VerifiedMeetingAnalysisPayload } from '../services/meetingAnalysisService.ts';
import {
  assembleTranscriptFromCaptions,
  reconcileCaptionBatch,
  type IncomingCaptionInput,
} from '../services/captionSyncService.ts';
import {
  buildDedupKey,
  computeScopedTranscriptHash,
} from '../lib/dedup.ts';
import { logger } from '../lib/logger.ts';
import type {
  ClarificationPriority,
  ReadinessStatus,
} from '../types/briefready.ts';
import type {
  BriefAppliedChangeSummary,
  BriefUpdateHistoryRecord,
  CaptionBatchAckResponse,
  CaptionSegmentStatus,
  GapStatus,
  MeetingCaptionRecord,
  MeetingCaptureStatus,
  MeetingDetailRecord,
  MeetingFileType,
  MeetingQuestionStatus,
  MeetingRequirementClassification,
  MeetingSourceType,
  MeetingStatus,
  MeetingSummaryRecord,
  RequirementConfidence,
  RequirementGapType,
} from '../types/meetings.ts';

export async function createMeetingWithTranscript(
  userId: number,
  input: {
    projectId: number | null;
    projectName: string;
    title: string;
    meetingDate: string;
    sourceType?: MeetingSourceType;
    consentConfirmed: boolean;
    originalFilename: string;
    fileType: MeetingFileType;
    fileSizeBytes: number;
    extractedText: string;
    wordCount: number;
  }
): Promise<MeetingDetailRecord> {
  try {
    // Verify project ownership if linking to an existing BriefReady project
    let verifiedProjectId: number | null = null;
    if (input.projectId) {
      const owned = await db.query.projects.findFirst({
        where: and(
          eq(projects.id, input.projectId),
          eq(projects.userId, userId)
        ),
      });
      if (!owned) {
        throw new Error('Selected BriefReady project was not found.');
      }
      verifiedProjectId = owned.id;
    }

    const transcriptHash = computeScopedTranscriptHash(
      verifiedProjectId,
      input.extractedText
    );

    const existingMeeting = await db.query.meetings.findFirst({
      where: and(
        eq(meetings.userId, userId),
        eq(meetings.transcriptHash, transcriptHash)
      ),
    });
    if (existingMeeting) {
      const existingDetail = await getMeetingDetail(userId, existingMeeting.id);
      if (existingDetail) {
        return existingDetail;
      }
    }

    const meetingId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(meetings)
        .values({
          userId,
          projectId: verifiedProjectId,
          projectName: input.projectName,
          title: input.title,
          meetingDate: input.meetingDate,
          sourceType: input.sourceType ?? 'transcript_upload',
          consentConfirmed: input.consentConfirmed,
          status: 'uploaded',
          transcriptHash,
        })
        .returning();

      await tx.insert(meetingTranscripts).values({
        meetingId: created.id,
        originalFilename: input.originalFilename,
        fileType: input.fileType,
        fileSizeBytes: input.fileSizeBytes,
        extractedText: input.extractedText,
        wordCount: input.wordCount,
      });

      return created.id;
    });

    const detail = await getMeetingDetail(userId, meetingId);
    if (!detail) {
      throw new Error('Unable to load newly created meeting.');
    }
    return detail;
  } catch (error) {
    const pgCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: string }).code)
        : undefined;
    if (pgCode === '23505') {
      const fallbackHash = computeScopedTranscriptHash(
        input.projectId ?? null,
        input.extractedText
      );
      const duplicate = await db.query.meetings.findFirst({
        where: and(
          eq(meetings.userId, userId),
          eq(meetings.transcriptHash, fallbackHash)
        ),
      });
      if (duplicate) {
        const detail = await getMeetingDetail(userId, duplicate.id);
        if (detail) return detail;
      }
    }
    logger.error('Database error creating meeting', { error });
    if (
      error instanceof Error &&
      error.message.includes('Selected BriefReady project')
    ) {
      throw error;
    }
    throw new Error('Failed to save uploaded meeting transcript.', {
      cause: error,
    });
  }
}

export async function listUserMeetings(
  userId: number,
  projectIdFilter?: number
): Promise<MeetingSummaryRecord[]> {
  try {
    const whereClause = projectIdFilter
      ? and(eq(meetings.userId, userId), eq(meetings.projectId, projectIdFilter))
      : eq(meetings.userId, userId);

    const rows = await db.query.meetings.findMany({
      where: whereClause,
      orderBy: [desc(meetings.createdAt)],
      with: {
        transcript: true,
        analysis: true,
        requirements: true,
        gaps: true,
        questions: true,
        captions: true,
      },
    });

    return rows.map((m) => ({
      id: m.id,
      projectId: m.projectId,
      projectName: m.projectName,
      title: m.title,
      meetingDate: m.meetingDate,
      sourceType: m.sourceType as MeetingSourceType,
      status: m.status as MeetingStatus,
      captureStatus: (m.captureStatus as MeetingCaptureStatus) ?? null,
      lastSyncedAt: m.lastSyncedAt ? m.lastSyncedAt.toISOString() : null,
      syncError: m.syncError ?? null,
      captionCount: m.captions.length,
      filename: m.transcript?.originalFilename ?? null,
      wordCount: m.transcript?.wordCount ?? 0,
      readinessStatus: (m.analysis?.readinessStatus as ReadinessStatus) ?? null,
      confirmedCount: m.requirements.filter(
        (r) => r.classification === 'confirmed'
      ).length,
      discussedCount: m.requirements.filter(
        (r) => r.classification === 'discussed_not_finalized'
      ).length,
      missingCount: m.requirements.filter((r) => r.classification === 'missing')
        .length,
      unclearCount: m.requirements.filter((r) => r.classification === 'unclear')
        .length,
      conflictingCount: m.requirements.filter(
        (r) => r.classification === 'conflicting'
      ).length,
      gapCount: m.gaps.length,
      pendingQuestionCount: m.questions.filter((q) => q.status === 'pending')
        .length,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database error listing meetings:', error);
    throw new Error('Failed to load your meeting history.', { cause: error });
  }
}

export async function getMeetingDetail(
  userId: number,
  meetingId: number
): Promise<MeetingDetailRecord | null> {
  try {
    const row = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
      with: {
        transcript: true,
        analysis: true,
        requirements: true,
        gaps: true,
        actionItems: true,
        questions: true,
        updateHistory: true,
        captions: true,
      },
    });

    if (!row) return null;

    const orderedCaptions: MeetingCaptionRecord[] = (row.captions ?? [])
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber || a.id - b.id)
      .map((c) => ({
        id: c.id,
        meetingId: c.meetingId,
        captionId: c.captionId,
        platform: c.platform as MeetingSourceType,
        speakerId: c.speakerId,
        speakerName: c.speakerName,
        text: c.text,
        timestamp: c.timestamp,
        capturedAt: c.capturedAt.toISOString(),
        sequenceNumber: c.sequenceNumber,
        captureStatus: c.captureStatus as CaptionSegmentStatus,
        sourceMetadata: c.sourceMetadata ?? null,
      }));

    return {
      id: row.id,
      projectId: row.projectId,
      projectName: row.projectName,
      title: row.title,
      meetingDate: row.meetingDate,
      sourceType: row.sourceType as MeetingSourceType,
      consentConfirmed: row.consentConfirmed,
      status: row.status as MeetingStatus,
      clientSessionId: row.clientSessionId ?? null,
      externalMeetingKey: row.externalMeetingKey ?? null,
      captureStatus: (row.captureStatus as MeetingCaptureStatus) ?? null,
      lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
      syncError: row.syncError ?? null,
      endedAt: row.endedAt ? row.endedAt.toISOString() : null,
      captions: orderedCaptions,
      transcript: row.transcript
        ? {
            id: row.transcript.id,
            meetingId: row.transcript.meetingId,
            originalFilename: row.transcript.originalFilename,
            fileType: row.transcript.fileType as MeetingFileType,
            fileSizeBytes: row.transcript.fileSizeBytes,
            extractedText: row.transcript.extractedText,
            wordCount: row.transcript.wordCount,
            createdAt: row.transcript.createdAt.toISOString(),
          }
        : null,
      analysis: row.analysis
        ? {
            id: row.analysis.id,
            meetingId: row.analysis.meetingId,
            meetingSummary: row.analysis.meetingSummary,
            requirementDependencies: row.analysis.requirementDependencies ?? [],
            readinessStatus: row.analysis.readinessStatus as ReadinessStatus,
            readinessReason: row.analysis.readinessReason,
            analyzedAt: row.analysis.analyzedAt.toISOString(),
          }
        : null,
      requirements: row.requirements
        .sort((a, b) => a.id - b.id)
        .map((r) => ({
          id: r.id,
          meetingId: r.meetingId,
          classification: r.classification as MeetingRequirementClassification,
          title: r.title,
          description: r.description,
          evidenceQuote: r.evidenceQuote,
          category: r.category,
          speaker: r.speaker,
          timestamp: r.timestamp,
          confidence: r.confidence as RequirementConfidence,
          isAiSuggestion: r.isAiSuggestion,
          conflictDetail: r.conflictDetail,
          createdAt: r.createdAt.toISOString(),
        })),
      gaps: row.gaps
        .sort((a, b) => a.id - b.id)
        .map((g) => ({
          id: g.id,
          meetingId: g.meetingId,
          gapType: g.gapType as RequirementGapType,
          title: g.title,
          description: g.description,
          existingBriefReference: g.existingBriefReference,
          meetingEvidence: g.meetingEvidence,
          recommendedAction: g.recommendedAction,
          severity: g.severity as ClarificationPriority,
          status: g.status as GapStatus,
          createdAt: g.createdAt.toISOString(),
        })),
      actionItems: row.actionItems
        .sort((a, b) => a.id - b.id)
        .map((a) => ({
          id: a.id,
          meetingId: a.meetingId ?? row.id,
          task: a.task,
          owner: a.owner,
          deadline: a.deadline,
          evidenceQuote: a.evidenceQuote,
          speaker: a.speaker,
          timestamp: a.timestamp,
          createdAt: a.createdAt.toISOString(),
        })),
      questions: row.questions
        .sort((a, b) => a.id - b.id)
        .map((q) => ({
          id: q.id,
          meetingId: q.meetingId,
          question: q.question,
          whyItMatters: q.whyItMatters,
          relatedRequirement: q.relatedRequirement,
          priority: q.priority as ClarificationPriority,
          status: q.status as MeetingQuestionStatus,
          clientAnswer: q.clientAnswer,
          createdAt: q.createdAt.toISOString(),
          updatedAt: q.updatedAt.toISOString(),
        })),
      updateHistory: row.updateHistory
        .sort((a, b) => b.appliedAt.getTime() - a.appliedAt.getTime())
        .map((h) => ({
          id: h.id,
          projectId: h.projectId,
          meetingId: h.meetingId,
          summary: h.summary,
          appliedChanges: h.appliedChanges,
          appliedAt: h.appliedAt.toISOString(),
        })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Database error loading meeting detail:', error);
    throw new Error('Failed to load meeting details.', { cause: error });
  }
}

export async function setMeetingStatus(
  userId: number,
  meetingId: number,
  status: MeetingStatus
) {
  try {
    await db
      .update(meetings)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)));
  } catch (error) {
    console.error('Database error updating meeting status:', error);
  }
}

export async function saveMeetingAnalysisResult(
  userId: number,
  meetingId: number,
  payload: VerifiedMeetingAnalysisPayload
): Promise<MeetingDetailRecord> {
  try {
    const owned = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
    });
    if (!owned) {
      throw new Error('Meeting not found.');
    }

    await db.transaction(async (tx) => {
      // Preserve any human answers/status on matching questions before re-analyzing
      const priorQuestions = await tx
        .select({
          question: meetingClarificationQuestions.question,
          status: meetingClarificationQuestions.status,
          clientAnswer: meetingClarificationQuestions.clientAnswer,
        })
        .from(meetingClarificationQuestions)
        .where(eq(meetingClarificationQuestions.meetingId, meetingId));

      const priorQuestionState = new Map<
        string,
        { status: string; clientAnswer: string | null }
      >();
      for (const pq of priorQuestions) {
        priorQuestionState.set(buildDedupKey(pq.question), {
          status: pq.status,
          clientAnswer: pq.clientAnswer,
        });
      }

      // Clear any previous analysis artifacts if re-analyzing the same meeting
      await tx
        .delete(meetingRequirements)
        .where(eq(meetingRequirements.meetingId, meetingId));
      await tx
        .delete(requirementGaps)
        .where(eq(requirementGaps.meetingId, meetingId));
      await tx
        .delete(meetingActionItems)
        .where(eq(meetingActionItems.meetingId, meetingId));
      await tx
        .delete(meetingClarificationQuestions)
        .where(eq(meetingClarificationQuestions.meetingId, meetingId));

      await tx
        .insert(meetingAnalyses)
        .values({
          meetingId,
          meetingSummary: payload.meetingSummary,
          requirementDependencies: payload.dependencies,
          readinessStatus: payload.readinessStatus,
          readinessReason: payload.readinessReason,
          analyzedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: meetingAnalyses.meetingId,
          set: {
            meetingSummary: payload.meetingSummary,
            requirementDependencies: payload.dependencies,
            readinessStatus: payload.readinessStatus,
            readinessReason: payload.readinessReason,
            analyzedAt: new Date(),
          },
        });

      if (payload.requirements.length > 0) {
        await tx
          .insert(meetingRequirements)
          .values(
            payload.requirements.map((r) => ({
              meetingId,
              classification: r.classification,
              title: r.title,
              description: r.description,
              evidenceQuote: r.evidenceQuote,
              category: r.category,
              speaker: r.speaker,
              timestamp: r.timestamp,
              confidence: r.confidence,
              isAiSuggestion: r.isAiSuggestion,
              conflictDetail: r.conflictDetail,
              dedupKey: buildDedupKey(r.classification, r.title),
            }))
          )
          .onConflictDoNothing({
            target: [meetingRequirements.meetingId, meetingRequirements.dedupKey],
          });
      }

      if (payload.gaps.length > 0) {
        await tx
          .insert(requirementGaps)
          .values(
            payload.gaps.map((g) => ({
              meetingId,
              gapType: g.gapType,
              title: g.title,
              description: g.description,
              existingBriefReference: g.existingBriefReference,
              meetingEvidence: g.meetingEvidence,
              recommendedAction: g.recommendedAction,
              severity: g.severity,
              status: 'open',
              dedupKey: buildDedupKey(g.gapType, g.title),
            }))
          )
          .onConflictDoNothing({
            target: [requirementGaps.meetingId, requirementGaps.dedupKey],
          });
      }

      if (payload.actionItems.length > 0) {
        await tx
          .insert(meetingActionItems)
          .values(
            payload.actionItems.map((a) => {
              const dl = resolveActionItemDeadline(a.deadline, owned.meetingDate);
              return {
                meetingId,
                projectId: owned.projectId,
                task: a.task,
                owner: a.owner,
                deadline: a.deadline,
                dueDateIso: dl.dueDateIso,
                needsDeadlineClarification: dl.needsDeadlineClarification,
                priority: 'medium',
                status: 'pending',
                isAiSuggestion: true,
                evidenceQuote: a.evidenceQuote,
                speaker: a.speaker,
                timestamp: a.timestamp,
                dedupKey: buildDedupKey(a.task, a.owner),
              };
            })
          )
          .onConflictDoNothing({
            target: [meetingActionItems.meetingId, meetingActionItems.dedupKey],
          });
      }

      if (payload.questions.length > 0) {
        await tx
          .insert(meetingClarificationQuestions)
          .values(
            payload.questions.map((q) => {
              const qKey = buildDedupKey(q.question);
              const preserved = priorQuestionState.get(qKey);
              return {
                meetingId,
                question: q.question,
                whyItMatters: q.whyItMatters,
                relatedRequirement: q.relatedRequirement,
                priority: q.priority,
                status: preserved?.status ?? 'pending',
                clientAnswer: preserved?.clientAnswer ?? null,
                dedupKey: qKey,
              };
            })
          )
          .onConflictDoNothing({
            target: [
              meetingClarificationQuestions.meetingId,
              meetingClarificationQuestions.dedupKey,
            ],
          });
      }

      await tx
        .update(meetings)
        .set({ status: 'analyzed', updatedAt: new Date() })
        .where(eq(meetings.id, meetingId));
    });

    const detail = await getMeetingDetail(userId, meetingId);
    if (!detail) {
      throw new Error('Failed to load analyzed meeting report.');
    }
    if (owned.projectId) {
      await syncProjectKnowledge(userId, owned.projectId).catch(() => {});
    }
    return detail;
  } catch (error) {
    console.error('Database error saving meeting analysis:', error);
    throw new Error('Failed to persist meeting analysis results.', {
      cause: error,
    });
  }
}

export async function updateMeetingQuestion(
  userId: number,
  meetingId: number,
  questionId: number,
  updates: {
    question?: string;
    whyItMatters?: string;
    priority?: ClarificationPriority;
    status?: MeetingQuestionStatus;
    clientAnswer?: string | null;
  }
): Promise<MeetingDetailRecord | null> {
  try {
    const owned = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
    });
    if (!owned) return null;

    const updated = await db
      .update(meetingClarificationQuestions)
      .set({
        ...(updates.question !== undefined ? { question: updates.question } : {}),
        ...(updates.whyItMatters !== undefined
          ? { whyItMatters: updates.whyItMatters }
          : {}),
        ...(updates.priority !== undefined ? { priority: updates.priority } : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.clientAnswer !== undefined
          ? { clientAnswer: updates.clientAnswer }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(meetingClarificationQuestions.id, questionId),
          eq(meetingClarificationQuestions.meetingId, meetingId)
        )
      )
      .returning({ id: meetingClarificationQuestions.id });

    if (updated.length === 0) return null;

    return getMeetingDetail(userId, meetingId);
  } catch (error) {
    console.error('Database error updating meeting question:', error);
    throw new Error('Failed to update meeting clarification question.', {
      cause: error,
    });
  }
}

export async function deleteMeetingQuestion(
  userId: number,
  meetingId: number,
  questionId: number
): Promise<MeetingDetailRecord | null> {
  try {
    const owned = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
    });
    if (!owned) return null;

    const deleted = await db
      .delete(meetingClarificationQuestions)
      .where(
        and(
          eq(meetingClarificationQuestions.id, questionId),
          eq(meetingClarificationQuestions.meetingId, meetingId)
        )
      )
      .returning({ id: meetingClarificationQuestions.id });

    if (deleted.length === 0) return null;
    return getMeetingDetail(userId, meetingId);
  } catch (error) {
    console.error('Database error deleting meeting question:', error);
    throw new Error('Failed to delete meeting question.', { cause: error });
  }
}

export async function updateMeetingGapStatus(
  userId: number,
  meetingId: number,
  gapId: number,
  status: GapStatus
): Promise<MeetingDetailRecord | null> {
  try {
    const owned = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
    });
    if (!owned) return null;

    const updated = await db
      .update(requirementGaps)
      .set({ status })
      .where(
        and(
          eq(requirementGaps.id, gapId),
          eq(requirementGaps.meetingId, meetingId)
        )
      )
      .returning({ id: requirementGaps.id });

    if (updated.length === 0) return null;
    return getMeetingDetail(userId, meetingId);
  } catch (error) {
    logger.error('Database error updating meeting gap status', { error });
    throw new Error('Failed to update requirement gap status.', { cause: error });
  }
}

export async function deleteMeetingRecord(
  userId: number,
  meetingId: number
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(meetings)
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)))
      .returning({ id: meetings.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database error deleting meeting:', error);
    throw new Error('Failed to delete meeting transcript and analysis.', {
      cause: error,
    });
  }
}

/**
 * Human-approved integration into an existing BriefReady Project Brief.
 * Never overwrites existing brief entries or original client requests; appends only approved selections
 * and logs a complete audit record in brief_update_history.
 */
export async function applyApprovedMeetingUpdatesToProject(
  userId: number,
  meetingId: number,
  selection: {
    projectId: number;
    selectedRequirementIds: number[];
    selectedGapIds: number[];
    selectedQuestionIds: number[];
  }
): Promise<{
  meeting: MeetingDetailRecord;
  historyEntry: BriefUpdateHistoryRecord;
}> {
  try {
    const [ownedMeeting, ownedProject] = await Promise.all([
      db.query.meetings.findFirst({
        where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
      }),
      db.query.projects.findFirst({
        where: and(
          eq(projects.id, selection.projectId),
          eq(projects.userId, userId)
        ),
        with: { brief: true },
      }),
    ]);

    if (!ownedMeeting) {
      throw new Error('Meeting not found.');
    }
    if (!ownedProject || !ownedProject.brief) {
      throw new Error('Target BriefReady project brief not found.');
    }

    const selectedReqs =
      selection.selectedRequirementIds.length > 0
        ? await db
            .select()
            .from(meetingRequirements)
            .where(
              and(
                eq(meetingRequirements.meetingId, meetingId),
                inArray(meetingRequirements.id, selection.selectedRequirementIds)
              )
            )
        : [];

    const selectedGaps =
      selection.selectedGapIds.length > 0
        ? await db
            .select()
            .from(requirementGaps)
            .where(
              and(
                eq(requirementGaps.meetingId, meetingId),
                inArray(requirementGaps.id, selection.selectedGapIds)
              )
            )
        : [];

    const selectedQuestions =
      selection.selectedQuestionIds.length > 0
        ? await db
            .select()
            .from(meetingClarificationQuestions)
            .where(
              and(
                eq(meetingClarificationQuestions.meetingId, meetingId),
                inArray(
                  meetingClarificationQuestions.id,
                  selection.selectedQuestionIds
                )
              )
            )
        : [];

    if (
      selectedReqs.length === 0 &&
      selectedGaps.length === 0 &&
      selectedQuestions.length === 0
    ) {
      throw new Error(
        'Select at least one requirement, gap, or question to apply to the project brief.'
      );
    }

    const existingBrief = ownedProject.brief;
    const nextConfirmedScope = [...(existingBrief.confirmedScope ?? [])];
    const nextFunctional = [...(existingBrief.functionalRequirements ?? [])];
    const nextNonFunctional = [...(existingBrief.nonFunctionalRequirements ?? [])];
    const nextDeliverables = [...(existingBrief.deliverablesChecklist ?? [])];
    const nextUnresolved = [...(existingBrief.unresolvedDecisions ?? [])];
    const nextBriefQuestions = [
      ...(existingBrief.clientClarificationQuestions ?? []),
    ];

    const appliedSummary: BriefAppliedChangeSummary = {
      addedConfirmedScope: [],
      addedUnresolvedDecisions: [],
      addedClarificationQuestions: [],
      resolvedGapIds: [],
    };

    const historyRow = await db.transaction(async (tx) => {
      // Link meeting to project if not already linked
      if (ownedMeeting.projectId !== ownedProject.id) {
        await tx
          .update(meetings)
          .set({ projectId: ownedProject.id, updatedAt: new Date() })
          .where(eq(meetings.id, meetingId));
      }

      const existingProjectQuestions = await tx
        .select({ question: clarificationQuestions.question })
        .from(clarificationQuestions)
        .where(eq(clarificationQuestions.projectId, ownedProject.id));
      const existingQuestionKeys = new Set(
        existingProjectQuestions.map((q) => buildDedupKey(q.question))
      );

      // 1. Apply approved meeting requirements (idempotent & NFR-aware)
      for (const req of selectedReqs) {
        const suffix = `[Meeting: ${ownedMeeting.title}]`;
        if (req.classification === 'confirmed') {
          const itemId = `mscope-${meetingId}-${req.id}`;
          if (!nextConfirmedScope.some((s) => s.id === itemId)) {
            nextConfirmedScope.push({
              id: itemId,
              title: req.title,
              description: `${req.description} ${suffix}`,
              sourceQuote: req.evidenceQuote,
              category: req.category,
              sourceType: 'confirmed',
            });
            appliedSummary.addedConfirmedScope.push({
              title: req.title,
              sourceQuote: req.evidenceQuote,
            });
          }

          if (isNonFunctionalCategory(req.category)) {
            const nfrId = `mnfr-${meetingId}-${req.id}`;
            if (!nextNonFunctional.some((n) => n.id === nfrId)) {
              nextNonFunctional.push({
                id: nfrId,
                title: req.title,
                description: `${req.description} ${suffix}`,
                sourceQuote: req.evidenceQuote,
                category: req.category,
                status: 'confirmed',
              });
            }
          } else {
            const funcId = `mfunc-${meetingId}-${req.id}`;
            if (!nextFunctional.some((f) => f.id === funcId)) {
              nextFunctional.push({
                id: funcId,
                title: req.title,
                description: `${req.description} ${suffix}`,
                sourceQuote: req.evidenceQuote,
                category: req.category,
                status: 'confirmed',
              });
            }
          }

          const delivId = `mdeliv-${meetingId}-${req.id}`;
          if (!nextDeliverables.some((d) => d.id === delivId)) {
            nextDeliverables.push({
              id: delivId,
              label: req.title,
              completed: false,
              sourceType: 'confirmed',
            });
          }

          await tx
            .insert(requirements)
            .values({
              projectId: ownedProject.id,
              status: 'confirmed',
              title: req.title,
              description: `${req.description} ${suffix}`,
              sourceQuote: req.evidenceQuote,
              category: req.category,
              reason: null,
              whatNeedsClarification: null,
              clarificationQuestion: null,
              dedupKey: buildDedupKey('confirmed', req.title),
            })
            .onConflictDoNothing({
              target: [requirements.projectId, requirements.dedupKey],
            });
        } else {
          // Discussed not finalized, unclear, conflicting, or missing -> strictly added to Unresolved Decisions (To Be Confirmed)
          const unresId = `munres-${meetingId}-${req.id}`;
          const reasonText =
            req.conflictDetail ||
            `${req.description} (${req.classification.replace(/_/g, ' ')})`;
          if (!nextUnresolved.some((u) => u.id === unresId)) {
            nextUnresolved.push({
              id: unresId,
              topic: `${req.title} ${suffix}`,
              reason: reasonText,
              status: 'To Be Confirmed',
            });
            appliedSummary.addedUnresolvedDecisions.push({
              topic: req.title,
              reason: reasonText,
            });
          }

          const mappedStatus =
            req.classification === 'missing' ? 'missing' : 'unclear';
          await tx
            .insert(requirements)
            .values({
              projectId: ownedProject.id,
              status: mappedStatus,
              title: req.title,
              description: `${req.description} ${suffix}`,
              sourceQuote:
                req.classification === 'missing' ? null : req.evidenceQuote,
              category: req.category,
              reason: reasonText,
              whatNeedsClarification: req.conflictDetail || null,
              clarificationQuestion: null,
              dedupKey: buildDedupKey(mappedStatus, req.title),
            })
            .onConflictDoNothing({
              target: [requirements.projectId, requirements.dedupKey],
            });
        }
      }

      // 2. Apply approved gaps to Unresolved Decisions and mark gap status as 'applied'
      for (const gap of selectedGaps) {
        const unresId = `mgap-${meetingId}-${gap.id}`;
        if (!nextUnresolved.some((u) => u.id === unresId)) {
          nextUnresolved.push({
            id: unresId,
            topic: `${gap.title} [Meeting Gap]`,
            reason: `${gap.description} Recommended action: ${gap.recommendedAction}`,
            status: 'To Be Confirmed',
          });
          appliedSummary.addedUnresolvedDecisions.push({
            topic: gap.title,
            reason: gap.description,
          });
        }
        appliedSummary.resolvedGapIds.push(gap.id);

        await tx
          .update(requirementGaps)
          .set({ status: 'applied' })
          .where(eq(requirementGaps.id, gap.id));
      }

      // 3. Apply approved clarification questions to project & brief (deduplicated)
      for (const q of selectedQuestions) {
        const bqId = `mbq-${meetingId}-${q.id}`;
        if (!nextBriefQuestions.some((item) => item.id === bqId)) {
          nextBriefQuestions.push({
            id: bqId,
            question: q.question,
            relatedRequirement: q.relatedRequirement,
            priority: q.priority as ClarificationPriority,
            isResolved: q.status === 'resolved',
          });
          appliedSummary.addedClarificationQuestions.push({
            question: q.question,
            priority: q.priority as ClarificationPriority,
          });
        }

        const qKey = buildDedupKey(q.question);
        if (!existingQuestionKeys.has(qKey)) {
          existingQuestionKeys.add(qKey);
          await tx.insert(clarificationQuestions).values({
            projectId: ownedProject.id,
            requirementId: null,
            question: q.question,
            relatedRequirement: q.relatedRequirement,
            whyItMatters: q.whyItMatters,
            priority: q.priority,
            priorityReason: `Generated from meeting "${ownedMeeting.title}" (${q.priority} priority).`,
            isResolved: q.status === 'resolved',
            clientAnswer: q.clientAnswer,
          });
        }
      }

      // 4. Persist updated brief (never modifying projects.originalRequest)
      const now = new Date();
      await tx
        .update(briefs)
        .set({
          confirmedScope: nextConfirmedScope,
          functionalRequirements: nextFunctional,
          nonFunctionalRequirements: nextNonFunctional,
          deliverablesChecklist: nextDeliverables,
          unresolvedDecisions: nextUnresolved,
          clientClarificationQuestions: nextBriefQuestions,
          updatedAt: now,
        })
        .where(eq(briefs.projectId, ownedProject.id));

      // 5. Recompute project readiness cleanly
      const [allReqs, allClars] = await Promise.all([
        tx
          .select({ status: requirements.status, title: requirements.title })
          .from(requirements)
          .where(eq(requirements.projectId, ownedProject.id)),
        tx
          .select({
            priority: clarificationQuestions.priority,
            isResolved: clarificationQuestions.isResolved,
            relatedRequirement: clarificationQuestions.relatedRequirement,
            question: clarificationQuestions.question,
          })
          .from(clarificationQuestions)
          .where(eq(clarificationQuestions.projectId, ownedProject.id)),
      ]);
      const { readinessStatus, blockingDecisions } = evaluateProjectReadiness(
        allReqs,
        allClars
      );
      await tx
        .update(projects)
        .set({
          readinessStatus,
          blockingDecisions,
          updatedAt: now,
        })
        .where(eq(projects.id, ownedProject.id));

      // 6. Write immutable BriefUpdateHistory audit entry
      const summaryParts: string[] = [];
      if (appliedSummary.addedConfirmedScope.length > 0) {
        summaryParts.push(
          `+${appliedSummary.addedConfirmedScope.length} confirmed scope item(s)`
        );
      }
      if (appliedSummary.addedUnresolvedDecisions.length > 0) {
        summaryParts.push(
          `+${appliedSummary.addedUnresolvedDecisions.length} unresolved decision(s)`
        );
      }
      if (appliedSummary.addedClarificationQuestions.length > 0) {
        summaryParts.push(
          `+${appliedSummary.addedClarificationQuestions.length} clarification question(s)`
        );
      }

      const [insertedHistory] = await tx
        .insert(briefUpdateHistory)
        .values({
          projectId: ownedProject.id,
          meetingId,
          userId,
          summary: `Approved updates from "${ownedMeeting.title}": ${summaryParts.join(', ')}.`,
          appliedChanges: appliedSummary,
          appliedAt: now,
        })
        .returning();

      return insertedHistory;
    });

    const refreshedMeeting = await getMeetingDetail(userId, meetingId);
    if (!refreshedMeeting) {
      throw new Error('Unable to refresh meeting after applying brief updates.');
    }

    return {
      meeting: refreshedMeeting,
      historyEntry: {
        id: historyRow.id,
        projectId: historyRow.projectId,
        meetingId: historyRow.meetingId,
        summary: historyRow.summary,
        appliedChanges: historyRow.appliedChanges,
        appliedAt: historyRow.appliedAt.toISOString(),
      },
    };
  } catch (error) {
    console.error('Database error applying meeting updates to brief:', error);
    if (
      error instanceof Error &&
      (error.message.includes('not found') ||
        error.message.includes('Select at least one'))
    ) {
      throw error;
    }
    throw new Error('Failed to apply approved updates to the project brief.', {
      cause: error,
    });
  }
}

export async function createOrGetLiveMeetingSession(
  userId: number,
  input: {
    clientSessionId: string;
    externalMeetingKey?: string;
    projectId: number | null;
    projectName: string;
    meetingTitle: string;
    meetingDate: string;
    sourceType: MeetingSourceType;
    consentConfirmed: boolean;
  }
): Promise<{ meeting: MeetingDetailRecord; created: boolean }> {
  try {
    let verifiedProjectId: number | null = null;
    if (input.projectId) {
      const owned = await db.query.projects.findFirst({
        where: and(
          eq(projects.id, input.projectId),
          eq(projects.userId, userId)
        ),
      });
      if (!owned) {
        throw new Error('Selected BriefReady project was not found.');
      }
      verifiedProjectId = owned.id;
    }

    const existing = await db.query.meetings.findFirst({
      where: and(
        eq(meetings.userId, userId),
        eq(meetings.clientSessionId, input.clientSessionId)
      ),
    });

    if (existing) {
      const detail = await getMeetingDetail(userId, existing.id);
      if (detail) {
        return { meeting: detail, created: false };
      }
    }

    const [inserted] = await db
      .insert(meetings)
      .values({
        userId,
        projectId: verifiedProjectId,
        projectName: input.projectName,
        title: input.meetingTitle,
        meetingDate: input.meetingDate,
        sourceType: input.sourceType,
        consentConfirmed: input.consentConfirmed,
        status: 'active',
        captureStatus: 'capturing',
        clientSessionId: input.clientSessionId,
        externalMeetingKey: input.externalMeetingKey ?? null,
      })
      .onConflictDoNothing({
        target: [meetings.userId, meetings.clientSessionId],
      })
      .returning();

    if (inserted) {
      const detail = await getMeetingDetail(userId, inserted.id);
      if (!detail) throw new Error('Unable to load newly created meeting session.');
      return { meeting: detail, created: true };
    }

    const concurrent = await db.query.meetings.findFirst({
      where: and(
        eq(meetings.userId, userId),
        eq(meetings.clientSessionId, input.clientSessionId)
      ),
    });
    if (!concurrent) {
      throw new Error('Failed to create or load live meeting session.');
    }
    const detail = await getMeetingDetail(userId, concurrent.id);
    if (!detail) throw new Error('Unable to load meeting session.');
    return { meeting: detail, created: false };
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('Selected BriefReady project')
    ) {
      throw error;
    }
    logger.error('Database error creating live meeting session', { error });
    throw new Error('Failed to create live meeting session.', { cause: error });
  }
}

export async function appendMeetingCaptionsBatch(
  userId: number,
  meetingId: number,
  input: {
    captions: IncomingCaptionInput[];
    captureStatus?: MeetingCaptureStatus;
    meetingStatus?: MeetingStatus;
  }
): Promise<CaptionBatchAckResponse | null> {
  try {
    const owned = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
    });
    if (!owned) return null;

    if (owned.projectId) {
      const ownedProject = await db.query.projects.findFirst({
        where: and(
          eq(projects.id, owned.projectId),
          eq(projects.userId, userId)
        ),
      });
      if (!ownedProject) {
        throw new Error('Linked project is not accessible for this user.');
      }
    }

    const now = new Date();
    const result = await db.transaction(async (tx) => {
      // Lock the parent meeting row so concurrent caption batches serialize safely
      await tx
        .select({ id: meetings.id })
        .from(meetings)
        .where(eq(meetings.id, meetingId))
        .for('update');

      const existingRows = await tx
        .select()
        .from(meetingCaptions)
        .where(eq(meetingCaptions.meetingId, meetingId))
        .orderBy(asc(meetingCaptions.sequenceNumber), asc(meetingCaptions.id));

      const reconciled = reconcileCaptionBatch(existingRows, input.captions);

      if (reconciled.toInsert.length > 0) {
        await tx
          .insert(meetingCaptions)
          .values(
            reconciled.toInsert.map((item) => ({
              meetingId,
              captionId: item.captionId,
              dedupKey: item.dedupKey,
              platform: item.platform,
              speakerId: item.speakerId ?? null,
              speakerName: item.cleanSpeakerName,
              text: item.cleanText,
              timestamp: item.timestamp ?? null,
              capturedAt: item.capturedAt ? new Date(item.capturedAt) : now,
              sequenceNumber: item.sequenceNumber,
              captureStatus: item.captureStatus,
              sourceMetadata: item.sourceMetadata ?? null,
              createdAt: now,
              updatedAt: now,
            }))
          )
          .onConflictDoNothing({
            target: [meetingCaptions.meetingId, meetingCaptions.captionId],
          });
      }

      for (const upd of reconciled.toUpdate) {
        await tx
          .update(meetingCaptions)
          .set({
            text: upd.cleanText,
            dedupKey: upd.dedupKey,
            speakerName: upd.cleanSpeakerName,
            speakerId: upd.speakerId ?? null,
            captureStatus: upd.captureStatus,
            updatedAt: now,
          })
          .where(
            and(
              eq(meetingCaptions.meetingId, meetingId),
              eq(meetingCaptions.captionId, upd.captionId)
            )
          );
      }

      const allOrdered = await tx
        .select()
        .from(meetingCaptions)
        .where(eq(meetingCaptions.meetingId, meetingId))
        .orderBy(asc(meetingCaptions.sequenceNumber), asc(meetingCaptions.id));

      const assembled = assembleTranscriptFromCaptions(allOrdered);
      if (assembled.extractedText) {
        const filename = `${owned.title.slice(0, 80)} (Live Captions).txt`;
        await tx
          .insert(meetingTranscripts)
          .values({
            meetingId,
            originalFilename: filename,
            fileType: 'live_capture',
            fileSizeBytes: assembled.fileSizeBytes,
            extractedText: assembled.extractedText,
            wordCount: assembled.wordCount,
          })
          .onConflictDoUpdate({
            target: meetingTranscripts.meetingId,
            set: {
              fileSizeBytes: assembled.fileSizeBytes,
              extractedText: assembled.extractedText,
              wordCount: assembled.wordCount,
            },
          });
      }

      const nextStatus: MeetingStatus =
        input.meetingStatus ??
        (owned.status === 'completed' || owned.status === 'analyzed'
          ? (owned.status as MeetingStatus)
          : 'capturing');
      const nextCaptureStatus: MeetingCaptureStatus =
        input.captureStatus ??
        ((owned.captureStatus as MeetingCaptureStatus) || 'capturing');

      await tx
        .update(meetings)
        .set({
          status: nextStatus,
          captureStatus: nextCaptureStatus,
          lastSyncedAt: now,
          syncError: null,
          updatedAt: now,
        })
        .where(eq(meetings.id, meetingId));

      return {
        meetingId,
        acceptedCaptionIds: reconciled.acceptedCaptionIds,
        alreadyExistingCaptionIds: reconciled.alreadyExistingCaptionIds,
        rejectedCaptions: reconciled.rejectedCaptions,
        totalCaptions: allOrdered.length,
        wordCount: assembled.wordCount,
        lastSyncedAt: now.toISOString(),
        meetingStatus: nextStatus,
        captureStatus: nextCaptureStatus,
      } satisfies CaptionBatchAckResponse;
    });

    return result;
  } catch (error) {
    logger.error('Database error appending caption batch', { error, meetingId });
    throw new Error('Failed to synchronize live captions to database.', {
      cause: error,
    });
  }
}

export async function completeLiveMeetingSession(
  userId: number,
  meetingId: number,
  status: 'completed' | 'interrupted' = 'completed'
): Promise<MeetingDetailRecord | null> {
  try {
    const owned = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
      with: { transcript: true },
    });
    if (!owned) return null;

    const now = new Date();
    let nextTranscriptHash: string | null = owned.transcriptHash;
    if (owned.transcript?.extractedText) {
      const candidateHash = computeScopedTranscriptHash(
        owned.projectId,
        owned.transcript.extractedText
      );
      const conflict = await db.query.meetings.findFirst({
        where: and(
          eq(meetings.userId, userId),
          eq(meetings.transcriptHash, candidateHash)
        ),
      });
      if (!conflict || conflict.id === meetingId) {
        nextTranscriptHash = candidateHash;
      }
    }

    const nextStatus: MeetingStatus =
      owned.status === 'analyzed' ? 'analyzed' : status;

    await db
      .update(meetings)
      .set({
        status: nextStatus,
        captureStatus: status === 'interrupted' ? 'interrupted' : 'completed',
        endedAt: owned.endedAt ?? now,
        transcriptHash: nextTranscriptHash,
        updatedAt: now,
      })
      .where(and(eq(meetings.id, meetingId), eq(meetings.userId, userId)));

    if (owned.projectId) {
      await syncProjectKnowledge(userId, owned.projectId).catch(() => {});
    }
    return getMeetingDetail(userId, meetingId);
  } catch (error) {
    logger.error('Database error completing live meeting session', { error, meetingId });
    throw new Error('Failed to complete meeting session.', { cause: error });
  }
}

export async function listMeetingCaptionsWindow(
  userId: number,
  meetingId: number,
  afterSeq = 0,
  limit = 500
): Promise<{
  captions: MeetingCaptionRecord[];
  hasMore: boolean;
} | null> {
  const owned = await db.query.meetings.findFirst({
    where: and(eq(meetings.id, meetingId), eq(meetings.userId, userId)),
  });
  if (!owned) return null;

  const rows = await db
    .select()
    .from(meetingCaptions)
    .where(
      and(
        eq(meetingCaptions.meetingId, meetingId),
        gt(meetingCaptions.sequenceNumber, afterSeq)
      )
    )
    .orderBy(asc(meetingCaptions.sequenceNumber), asc(meetingCaptions.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;

  return {
    captions: slice.map((c) => ({
      id: c.id,
      meetingId: c.meetingId,
      captionId: c.captionId,
      platform: c.platform as MeetingSourceType,
      speakerId: c.speakerId,
      speakerName: c.speakerName,
      text: c.text,
      timestamp: c.timestamp,
      capturedAt: c.capturedAt.toISOString(),
      sequenceNumber: c.sequenceNumber,
      captureStatus: c.captureStatus as CaptionSegmentStatus,
      sourceMetadata: c.sourceMetadata ?? null,
    })),
    hasMore,
  };
}

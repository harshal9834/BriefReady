import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  briefs,
  briefUpdateHistory,
  clarificationQuestions,
  meetingActionItems,
  meetingAnalyses,
  meetingClarificationQuestions,
  meetingRequirements,
  meetings,
  meetingTranscripts,
  projects,
  requirementGaps,
  requirements,
} from './schema.ts';
import { evaluateProjectReadiness } from '../services/requirementService.ts';
import type { VerifiedMeetingAnalysisPayload } from '../services/meetingAnalysisService.ts';
import type {
  ClarificationPriority,
  ReadinessStatus,
} from '../types/briefready.ts';
import type {
  BriefAppliedChangeSummary,
  BriefUpdateHistoryRecord,
  GapStatus,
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
    console.error('Database error creating meeting:', error);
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
      },
    });

    if (!row) return null;

    return {
      id: row.id,
      projectId: row.projectId,
      projectName: row.projectName,
      title: row.title,
      meetingDate: row.meetingDate,
      sourceType: row.sourceType as MeetingSourceType,
      consentConfirmed: row.consentConfirmed,
      status: row.status as MeetingStatus,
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
          meetingId: a.meetingId,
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
        await tx.insert(meetingRequirements).values(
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
          }))
        );
      }

      if (payload.gaps.length > 0) {
        await tx.insert(requirementGaps).values(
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
          }))
        );
      }

      if (payload.actionItems.length > 0) {
        await tx.insert(meetingActionItems).values(
          payload.actionItems.map((a) => ({
            meetingId,
            task: a.task,
            owner: a.owner,
            deadline: a.deadline,
            evidenceQuote: a.evidenceQuote,
            speaker: a.speaker,
            timestamp: a.timestamp,
          }))
        );
      }

      if (payload.questions.length > 0) {
        await tx.insert(meetingClarificationQuestions).values(
          payload.questions.map((q) => ({
            meetingId,
            question: q.question,
            whyItMatters: q.whyItMatters,
            relatedRequirement: q.relatedRequirement,
            priority: q.priority,
            status: 'pending',
            clientAnswer: null,
          }))
        );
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

      // 1. Apply approved meeting requirements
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
            nextFunctional.push({
              id: `mfunc-${meetingId}-${req.id}`,
              title: req.title,
              description: `${req.description} ${suffix}`,
              sourceQuote: req.evidenceQuote,
              category: req.category,
              status: 'confirmed',
            });
            nextDeliverables.push({
              id: `mdeliv-${meetingId}-${req.id}`,
              label: req.title,
              completed: false,
              sourceType: 'confirmed',
            });
            appliedSummary.addedConfirmedScope.push({
              title: req.title,
              sourceQuote: req.evidenceQuote,
            });
          }

          await tx.insert(requirements).values({
            projectId: ownedProject.id,
            status: 'confirmed',
            title: req.title,
            description: `${req.description} ${suffix}`,
            sourceQuote: req.evidenceQuote,
            category: req.category,
            reason: null,
            whatNeedsClarification: null,
            clarificationQuestion: null,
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

          await tx.insert(requirements).values({
            projectId: ownedProject.id,
            status: req.classification === 'missing' ? 'missing' : 'unclear',
            title: req.title,
            description: `${req.description} ${suffix}`,
            sourceQuote: req.classification === 'missing' ? null : req.evidenceQuote,
            category: req.category,
            reason: reasonText,
            whatNeedsClarification: req.conflictDetail || null,
            clarificationQuestion: null,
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

      // 3. Apply approved clarification questions to project & brief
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

      // 4. Persist updated brief (never modifying projects.originalRequest)
      const now = new Date();
      await tx
        .update(briefs)
        .set({
          confirmedScope: nextConfirmedScope,
          functionalRequirements: nextFunctional,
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

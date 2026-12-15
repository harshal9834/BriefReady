import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  briefs,
  briefUpdateHistory,
  clarificationQuestions,
  meetings,
  projects,
  requirementAcceptanceCriteria,
  requirementConflicts,
  requirementDependencies,
  requirementDuplicates,
  requirements,
  requirementVersions,
  scopeChangeReports,
} from './schema.ts';
import {
  getProjectDetail,
  recalculateAndPersistReadiness,
} from './projectsRepo.ts';
import { syncProjectKnowledge } from './knowledgeRepo.ts';
import { buildDedupKey, computeContentHash } from '../lib/dedup.ts';
import { logger } from '../lib/logger.ts';
import type { VerifiedDeepIntelligenceResult, VerifiedScopeChangeResult } from '../services/requirementIntelligenceService.ts';
import type {
  AcceptanceCriterionRecord,
  ConflictResolutionStatus,
  DependencyEdgeType,
  DuplicateResolutionStatus,
  ProjectDetailRecord,
  ProjectIntelligenceSnapshot,
  RequirementApprovalStatus,
  RequirementConflictRecord,
  RequirementDependencyEdgeRecord,
  RequirementDuplicateRecord,
  RequirementRecord,
  RequirementSourceType,
  RequirementStatus,
  RequirementVersionRecord,
  ScopeChangeReportRecord,
} from '../types/briefready.ts';

function serializeReq(r: typeof requirements.$inferSelect): RequirementRecord {
  return {
    id: r.id,
    projectId: r.projectId,
    status: r.status as RequirementStatus,
    title: r.title,
    description: r.description,
    sourceQuote: r.sourceQuote,
    category: r.category,
    reason: r.reason,
    whatNeedsClarification: r.whatNeedsClarification,
    clarificationQuestion: r.clarificationQuestion,
    sourceType: (r.sourceType as RequirementSourceType) ?? 'client_message',
    sourceAuthor: r.sourceAuthor ?? null,
    sourceLocation: r.sourceLocation ?? null,
    confidenceScore: r.confidenceScore ?? 75,
    approvalStatus: (r.approvalStatus as RequirementApprovalStatus) ?? 'awaiting_review',
    isAiSuggestion: r.isAiSuggestion ?? false,
    version: r.version ?? 1,
    mergedIntoRequirementId: r.mergedIntoRequirementId ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeCriterion(
  c: typeof requirementAcceptanceCriteria.$inferSelect
): AcceptanceCriterionRecord {
  return {
    id: c.id,
    requirementId: c.requirementId,
    projectId: c.projectId,
    criterionText: c.criterionText,
    approvalStatus: c.approvalStatus as 'ai_suggested' | 'approved' | 'rejected',
    isAiSuggestion: c.isAiSuggestion,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

function serializeConflict(
  c: typeof requirementConflicts.$inferSelect
): RequirementConflictRecord {
  return {
    id: c.id,
    projectId: c.projectId,
    requirementAId: c.requirementAId,
    requirementBId: c.requirementBId,
    sourceAText: c.sourceAText,
    sourceAQuote: c.sourceAQuote,
    sourceALabel: c.sourceALabel,
    sourceBText: c.sourceBText,
    sourceBQuote: c.sourceBQuote,
    sourceBLabel: c.sourceBLabel,
    explanation: c.explanation,
    severity: c.severity as 'critical' | 'important',
    resolutionStatus: c.resolutionStatus as ConflictResolutionStatus,
    resolutionNote: c.resolutionNote,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

function serializeDuplicate(
  d: typeof requirementDuplicates.$inferSelect
): RequirementDuplicateRecord {
  return {
    id: d.id,
    projectId: d.projectId,
    primaryRequirementId: d.primaryRequirementId,
    duplicateRequirementId: d.duplicateRequirementId,
    similarityReason: d.similarityReason,
    similarityScore: d.similarityScore,
    status: d.status as DuplicateResolutionStatus,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

function serializeDependency(
  dep: typeof requirementDependencies.$inferSelect
): RequirementDependencyEdgeRecord {
  return {
    id: dep.id,
    projectId: dep.projectId,
    parentRequirementId: dep.parentRequirementId,
    dependentRequirementId: dep.dependentRequirementId,
    parentTitle: dep.parentTitle,
    dependentTitle: dep.dependentTitle,
    dependencyType: dep.dependencyType as DependencyEdgeType,
    reason: dep.reason,
    isAiSuggestion: dep.isAiSuggestion,
    approvalStatus: dep.approvalStatus as 'ai_suggested' | 'approved' | 'rejected',
    createdAt: dep.createdAt.toISOString(),
  };
}

function serializeScopeReport(
  s: typeof scopeChangeReports.$inferSelect
): ScopeChangeReportRecord {
  return {
    id: s.id,
    projectId: s.projectId,
    requestText: s.requestText,
    newFeatureTitle: s.newFeatureTitle,
    newFeatureDescription: s.newFeatureDescription,
    originalScopeRefs: s.originalScopeRefs ?? [],
    affectedRequirements: s.affectedRequirements ?? [],
    newDependencies: s.newDependencies ?? [],
    technicalImpact: s.technicalImpact,
    timelineImpact: s.timelineImpact,
    costImpact: s.costImpact,
    risks: s.risks ?? [],
    clarificationQuestions: s.clarificationQuestions ?? [],
    approvalStatus: s.approvalStatus as 'awaiting_review' | 'approved' | 'rejected',
    reviewNote: s.reviewNote,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

export async function getProjectIntelligenceSnapshot(
  userId: number,
  projectId: number
): Promise<ProjectIntelligenceSnapshot | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const [reqRows, acRows, conflictRows, dupRows, depRows, scopeRows] =
    await Promise.all([
      db
        .select()
        .from(requirements)
        .where(eq(requirements.projectId, projectId))
        .orderBy(asc(requirements.id)),
      db
        .select()
        .from(requirementAcceptanceCriteria)
        .where(eq(requirementAcceptanceCriteria.projectId, projectId))
        .orderBy(asc(requirementAcceptanceCriteria.id)),
      db
        .select()
        .from(requirementConflicts)
        .where(eq(requirementConflicts.projectId, projectId))
        .orderBy(desc(requirementConflicts.createdAt)),
      db
        .select()
        .from(requirementDuplicates)
        .where(eq(requirementDuplicates.projectId, projectId))
        .orderBy(desc(requirementDuplicates.similarityScore)),
      db
        .select()
        .from(requirementDependencies)
        .where(eq(requirementDependencies.projectId, projectId))
        .orderBy(asc(requirementDependencies.id)),
      db
        .select()
        .from(scopeChangeReports)
        .where(eq(scopeChangeReports.projectId, projectId))
        .orderBy(desc(scopeChangeReports.createdAt)),
    ]);

  const serializedReqs = reqRows.map(serializeReq);
  const serializedConflicts = conflictRows.map(serializeConflict);
  const serializedDups = dupRows.map(serializeDuplicate);
  const serializedScopes = scopeRows.map(serializeScopeReport);

  return {
    projectId,
    requirements: serializedReqs,
    acceptanceCriteria: acRows.map(serializeCriterion),
    conflicts: serializedConflicts,
    duplicates: serializedDups,
    dependencies: depRows.map(serializeDependency),
    scopeChanges: serializedScopes,
    summary: {
      totalRequirements: serializedReqs.length,
      confirmedCount: serializedReqs.filter((r) => r.status === 'confirmed').length,
      approvedCount: serializedReqs.filter((r) => r.status === 'approved').length,
      unclearCount: serializedReqs.filter((r) => r.status === 'unclear').length,
      missingCount: serializedReqs.filter((r) => r.status === 'missing').length,
      conflictingCount: serializedReqs.filter((r) => r.status === 'conflicting').length,
      duplicateCount: serializedReqs.filter((r) => r.status === 'duplicate').length,
      proposedCount: serializedReqs.filter((r) => r.status === 'proposed').length,
      rejectedCount: serializedReqs.filter((r) => r.status === 'rejected').length,
      pendingApprovalsCount: serializedReqs.filter(
        (r) =>
          r.approvalStatus === 'ai_suggested' ||
          r.approvalStatus === 'awaiting_review'
      ).length,
      openConflictsCount: serializedConflicts.filter(
        (c) => c.resolutionStatus === 'open'
      ).length,
      pendingDuplicatesCount: serializedDups.filter((d) => d.status === 'pending')
        .length,
      pendingScopeChangesCount: serializedScopes.filter(
        (s) => s.approvalStatus === 'awaiting_review'
      ).length,
    },
  };
}

export async function listProjectMeetingTranscriptSnippets(
  userId: number,
  projectId: number
): Promise<Array<{ id: number; title: string; date: string; text: string }>> {
  const rows = await db.query.meetings.findMany({
    where: and(eq(meetings.userId, userId), eq(meetings.projectId, projectId)),
    with: { transcript: true },
    orderBy: [desc(meetings.createdAt)],
  });

  return rows
    .filter((m) => Boolean(m.transcript?.extractedText))
    .slice(0, 5)
    .map((m) => ({
      id: m.id,
      title: m.title,
      date: m.meetingDate,
      text: m.transcript!.extractedText,
    }));
}

export function computeProjectIntelligenceHash(
  project: ProjectDetailRecord,
  meetingSnippets: Array<{ id: number; text: string }>
): string {
  const payload = {
    reqs: project.requirements.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      status: r.status,
      approvalStatus: r.approvalStatus,
    })),
    clars: project.clarifications.map((c) => ({
      id: c.id,
      isResolved: c.isResolved,
      answer: c.clientAnswer,
    })),
    meetings: meetingSnippets.map((m) => ({
      id: m.id,
      hash: computeContentHash(m.text),
    })),
  };
  return computeContentHash(JSON.stringify(payload));
}

export async function getProjectIntelligenceHash(
  userId: number,
  projectId: number
): Promise<string | null> {
  const row = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    columns: { intelligenceHash: true },
  });
  return row?.intelligenceHash ?? null;
}

export async function saveDeepIntelligenceResults(
  userId: number,
  projectId: number,
  inputHash: string,
  result: VerifiedDeepIntelligenceResult
): Promise<ProjectIntelligenceSnapshot> {
  await db.transaction(async (tx) => {
    const existingQs = await tx
      .select({ question: clarificationQuestions.question })
      .from(clarificationQuestions)
      .where(eq(clarificationQuestions.projectId, projectId));
    const existingQKeys = new Set(
      existingQs.map((q) => q.question.trim().toLowerCase())
    );

    for (const amb of result.ambiguityUpdates) {
      if (amb.requirementId) {
        const reqRow = await tx.query.requirements.findFirst({
          where: and(
            eq(requirements.id, amb.requirementId),
            eq(requirements.projectId, projectId)
          ),
        });
        // Never overwrite human-approved requirement text; only enrich clarification hints
        if (reqRow && reqRow.approvalStatus !== 'approved') {
          await tx
            .update(requirements)
            .set({
              whatNeedsClarification:
                reqRow.whatNeedsClarification ||
                `Vague phrases: ${amb.vaguePhrases.join(', ')}. ${amb.whyAmbiguous}`.slice(
                  0,
                  1000
                ),
              clarificationQuestion:
                reqRow.clarificationQuestion ||
                amb.clarificationQuestions[0]?.question ||
                null,
              updatedAt: new Date(),
            })
            .where(eq(requirements.id, reqRow.id));
        }
      }

      for (const q of amb.clarificationQuestions) {
        const key = q.question.trim().toLowerCase();
        if (!existingQKeys.has(key)) {
          existingQKeys.add(key);
          await tx.insert(clarificationQuestions).values({
            projectId,
            requirementId: amb.requirementId,
            question: q.question,
            relatedRequirement: q.relatedRequirement,
            whyItMatters: q.whyItMatters,
            priority: q.priority,
            priorityReason: 'Detected by Phase 3 Ambiguity Detection Engine',
            isResolved: false,
            clientAnswer: null,
          });
        }
      }
    }

    if (result.conflicts.length > 0) {
      await tx
        .insert(requirementConflicts)
        .values(
          result.conflicts.map((c) => ({
            projectId,
            requirementAId: c.requirementAId,
            requirementBId: c.requirementBId,
            sourceAText: c.sourceAText,
            sourceAQuote: c.sourceAQuote,
            sourceALabel: c.sourceALabel,
            sourceBText: c.sourceBText,
            sourceBQuote: c.sourceBQuote,
            sourceBLabel: c.sourceBLabel,
            explanation: c.explanation,
            severity: c.severity,
            resolutionStatus: 'open',
            dedupKey: c.dedupKey,
          }))
        )
        .onConflictDoNothing({
          target: [requirementConflicts.projectId, requirementConflicts.dedupKey],
        });
    }

    if (result.duplicates.length > 0) {
      await tx
        .insert(requirementDuplicates)
        .values(
          result.duplicates.map((d) => ({
            projectId,
            primaryRequirementId: d.primaryRequirementId,
            duplicateRequirementId: d.duplicateRequirementId,
            similarityScore: d.similarityScore,
            similarityReason: d.similarityReason,
            status: 'pending',
            dedupKey: d.dedupKey,
          }))
        )
        .onConflictDoNothing({
          target: [requirementDuplicates.projectId, requirementDuplicates.dedupKey],
        });
    }

    if (result.dependencies.length > 0) {
      await tx
        .insert(requirementDependencies)
        .values(
          result.dependencies.map((dep) => ({
            projectId,
            parentRequirementId: dep.parentRequirementId,
            dependentRequirementId: dep.dependentRequirementId,
            parentTitle: dep.parentTitle,
            dependentTitle: dep.dependentTitle,
            dependencyType: dep.dependencyType,
            reason: dep.reason,
            isAiSuggestion: true,
            approvalStatus: 'ai_suggested',
            dedupKey: dep.dedupKey,
          }))
        )
        .onConflictDoNothing({
          target: [
            requirementDependencies.projectId,
            requirementDependencies.dedupKey,
          ],
        });
    }

    await tx
      .update(projects)
      .set({ intelligenceHash: inputHash, updatedAt: new Date() })
      .where(eq(projects.id, projectId));

    await recalculateAndPersistReadiness(tx, projectId);
  });

  const snapshot = await getProjectIntelligenceSnapshot(userId, projectId);
  if (!snapshot) {
    throw new Error('Failed to load updated intelligence snapshot.');
  }
  return snapshot;
}

export async function listAcceptanceCriteriaForRequirement(
  userId: number,
  projectId: number,
  requirementId: number
): Promise<AcceptanceCriterionRecord[] | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const rows = await db
    .select()
    .from(requirementAcceptanceCriteria)
    .where(
      and(
        eq(requirementAcceptanceCriteria.projectId, projectId),
        eq(requirementAcceptanceCriteria.requirementId, requirementId)
      )
    )
    .orderBy(asc(requirementAcceptanceCriteria.id));

  return rows.map(serializeCriterion);
}

export async function saveAcceptanceCriteriaForRequirement(
  userId: number,
  projectId: number,
  requirementId: number,
  criteriaList: string[]
): Promise<AcceptanceCriterionRecord[] | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  if (criteriaList.length > 0) {
    await db
      .insert(requirementAcceptanceCriteria)
      .values(
        criteriaList.map((text) => ({
          requirementId,
          projectId,
          criterionText: text,
          approvalStatus: 'ai_suggested',
          isAiSuggestion: true,
          dedupKey: buildDedupKey(text),
        }))
      )
      .onConflictDoNothing({
        target: [
          requirementAcceptanceCriteria.requirementId,
          requirementAcceptanceCriteria.dedupKey,
        ],
      });
  }

  return listAcceptanceCriteriaForRequirement(userId, projectId, requirementId);
}

export async function updateAcceptanceCriterionRecord(
  userId: number,
  projectId: number,
  criterionId: number,
  updates: {
    criterionText?: string;
    approvalStatus?: 'ai_suggested' | 'approved' | 'rejected';
  }
): Promise<AcceptanceCriterionRecord | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const existing = await db.query.requirementAcceptanceCriteria.findFirst({
    where: and(
      eq(requirementAcceptanceCriteria.id, criterionId),
      eq(requirementAcceptanceCriteria.projectId, projectId)
    ),
  });
  if (!existing) return null;

  const nextText = updates.criterionText ?? existing.criterionText;
  const nextStatus = updates.approvalStatus ?? existing.approvalStatus;

  const [updated] = await db
    .update(requirementAcceptanceCriteria)
    .set({
      criterionText: nextText,
      approvalStatus: nextStatus,
      isAiSuggestion: nextStatus === 'ai_suggested',
      editedByUserId: userId,
      dedupKey: buildDedupKey(nextText),
      updatedAt: new Date(),
    })
    .where(eq(requirementAcceptanceCriteria.id, criterionId))
    .returning();

  return serializeCriterion(updated);
}

export async function applyRequirementDecisionRecord(
  userId: number,
  projectId: number,
  requirementId: number,
  action: 'approve' | 'reject' | 'propose' | 'reset_review',
  reason?: string
): Promise<{
  project: ProjectDetailRecord;
  requirement: RequirementRecord;
} | null> {
  const resultId = await db.transaction(async (tx) => {
    const owned = await tx.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!owned) return null;

    const existing = await tx.query.requirements.findFirst({
      where: and(
        eq(requirements.id, requirementId),
        eq(requirements.projectId, projectId)
      ),
    });
    if (!existing) return null;

    let nextStatus = existing.status as RequirementStatus;
    let nextApproval: RequirementApprovalStatus = existing.approvalStatus as RequirementApprovalStatus;
    let nextIsAiSuggestion = existing.isAiSuggestion;

    if (action === 'approve') {
      nextStatus = 'approved';
      nextApproval = 'approved';
      nextIsAiSuggestion = false;
    } else if (action === 'reject') {
      nextStatus = 'rejected';
      nextApproval = 'rejected';
    } else if (action === 'propose') {
      nextStatus = 'proposed';
      nextApproval = 'awaiting_review';
    } else {
      nextApproval = 'awaiting_review';
    }

    const nextVersion = (existing.version ?? 1) + 1;
    const diffSummary: Record<string, { before: unknown; after: unknown }> = {};
    if (nextStatus !== existing.status) {
      diffSummary.status = { before: existing.status, after: nextStatus };
    }
    if (nextApproval !== existing.approvalStatus) {
      diffSummary.approvalStatus = {
        before: existing.approvalStatus,
        after: nextApproval,
      };
    }

    const [updated] = await tx
      .update(requirements)
      .set({
        status: nextStatus,
        approvalStatus: nextApproval,
        isAiSuggestion: nextIsAiSuggestion,
        version: nextVersion,
        dedupKey: buildDedupKey(nextStatus, existing.title),
        updatedAt: new Date(),
      })
      .where(eq(requirements.id, requirementId))
      .returning();

    // Ensure pre-Phase-3 legacy requirements retain an immutable v1 snapshot before recording v2+
    const existingHistory = await tx
      .select({ id: requirementVersions.id })
      .from(requirementVersions)
      .where(eq(requirementVersions.requirementId, requirementId))
      .limit(1);
    if (existingHistory.length === 0) {
      await tx.insert(requirementVersions).values({
        requirementId,
        projectId,
        versionNumber: existing.version ?? 1,
        title: existing.title,
        description: existing.description,
        status: existing.status,
        category: existing.category,
        approvalStatus: existing.approvalStatus,
        sourceQuote: existing.sourceQuote,
        changedByUserId: userId,
        changedByLabel: 'Initial Record Snapshot',
        changeReason: 'Preserved baseline before decision',
        diffSummary: null,
        createdAt: existing.createdAt,
      });
    }

    await tx.insert(requirementVersions).values({
      requirementId,
      projectId,
      versionNumber: nextVersion,
      title: updated.title,
      description: updated.description,
      status: updated.status,
      category: updated.category,
      approvalStatus: updated.approvalStatus,
      sourceQuote: updated.sourceQuote,
      changedByUserId: userId,
      changedByLabel: 'Workspace User',
      changeReason: reason || `Requirement ${action}`,
      diffSummary: Object.keys(diffSummary).length > 0 ? diffSummary : null,
    });

    await recalculateAndPersistReadiness(tx, projectId);
    return updated;
  });

  if (!resultId) return null;
  await syncProjectKnowledge(userId, projectId).catch(() => {});
  const project = await getProjectDetail(userId, projectId);
  if (!project) return null;
  return { project, requirement: serializeReq(resultId) };
}

export async function getRequirementVersionHistory(
  userId: number,
  projectId: number,
  requirementId: number
): Promise<RequirementVersionRecord[] | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const rows = await db
    .select()
    .from(requirementVersions)
    .where(
      and(
        eq(requirementVersions.projectId, projectId),
        eq(requirementVersions.requirementId, requirementId)
      )
    )
    .orderBy(desc(requirementVersions.versionNumber), desc(requirementVersions.id));

  return rows.map((v) => ({
    id: v.id,
    requirementId: v.requirementId,
    projectId: v.projectId,
    versionNumber: v.versionNumber,
    title: v.title,
    description: v.description,
    status: v.status as RequirementStatus,
    category: v.category,
    approvalStatus: v.approvalStatus as RequirementApprovalStatus,
    sourceQuote: v.sourceQuote,
    changedByUserId: v.changedByUserId,
    changedByLabel: v.changedByLabel,
    changeReason: v.changeReason,
    diffSummary: v.diffSummary ?? null,
    createdAt: v.createdAt.toISOString(),
  }));
}

export async function resolveRequirementConflictRecord(
  userId: number,
  projectId: number,
  conflictId: number,
  input: {
    resolutionStatus: ConflictResolutionStatus;
    resolutionNote?: string;
    mergedTitle?: string;
    mergedDescription?: string;
  }
): Promise<RequirementConflictRecord | null> {
  const updated = await db.transaction(async (tx) => {
    const owned = await tx.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!owned) return null;

    const existing = await tx.query.requirementConflicts.findFirst({
      where: and(
        eq(requirementConflicts.id, conflictId),
        eq(requirementConflicts.projectId, projectId)
      ),
    });
    if (!existing) return null;

    const [saved] = await tx
      .update(requirementConflicts)
      .set({
        resolutionStatus: input.resolutionStatus,
        resolutionNote: input.resolutionNote ?? existing.resolutionNote,
        resolvedByUserId: userId,
        updatedAt: new Date(),
      })
      .where(eq(requirementConflicts.id, conflictId))
      .returning();

    // Update linked requirement statuses safely (never deleting historical requirements)
    const rejectReq = async (reqId: number | null, reason: string) => {
      if (!reqId) return;
      const r = await tx.query.requirements.findFirst({
        where: and(eq(requirements.id, reqId), eq(requirements.projectId, projectId)),
      });
      if (!r) return;
      const nextVer = (r.version ?? 1) + 1;
      await tx
        .update(requirements)
        .set({
          status: 'rejected',
          approvalStatus: 'rejected',
          version: nextVer,
          dedupKey: buildDedupKey('rejected', r.title),
          updatedAt: new Date(),
        })
        .where(eq(requirements.id, reqId));
      await tx.insert(requirementVersions).values({
        requirementId: reqId,
        projectId,
        versionNumber: nextVer,
        title: r.title,
        description: r.description,
        status: 'rejected',
        category: r.category,
        approvalStatus: 'rejected',
        sourceQuote: r.sourceQuote,
        changedByUserId: userId,
        changedByLabel: 'Conflict Resolution',
        changeReason: reason,
        diffSummary: { status: { before: r.status, after: 'rejected' } },
      });
    };

    if (input.resolutionStatus === 'resolved_keep_a') {
      await rejectReq(existing.requirementBId, 'Superseded during conflict resolution (kept A)');
    } else if (input.resolutionStatus === 'resolved_keep_b') {
      await rejectReq(existing.requirementAId, 'Superseded during conflict resolution (kept B)');
    } else if (input.resolutionStatus === 'resolved_merged' && existing.requirementAId) {
      const reqA = await tx.query.requirements.findFirst({
        where: eq(requirements.id, existing.requirementAId),
      });
      if (reqA) {
        const nextTitle = input.mergedTitle ?? reqA.title;
        const nextDesc = input.mergedDescription ?? reqA.description;
        const nextVer = (reqA.version ?? 1) + 1;
        await tx
          .update(requirements)
          .set({
            title: nextTitle,
            description: nextDesc,
            status: 'approved',
            approvalStatus: 'approved',
            version: nextVer,
            dedupKey: buildDedupKey('approved', nextTitle),
            updatedAt: new Date(),
          })
          .where(eq(requirements.id, reqA.id));
        await tx.insert(requirementVersions).values({
          requirementId: reqA.id,
          projectId,
          versionNumber: nextVer,
          title: nextTitle,
          description: nextDesc,
          status: 'approved',
          category: reqA.category,
          approvalStatus: 'approved',
          sourceQuote: reqA.sourceQuote,
          changedByUserId: userId,
          changedByLabel: 'Conflict Resolution',
          changeReason: input.resolutionNote || 'Merged conflicting statements',
          diffSummary: {
            title: { before: reqA.title, after: nextTitle },
            description: { before: reqA.description, after: nextDesc },
          },
        });
      }
      if (existing.requirementBId) {
        await rejectReq(existing.requirementBId, 'Merged into primary requirement');
      }
    }

    await recalculateAndPersistReadiness(tx, projectId);
    return saved;
  });

  return updated ? serializeConflict(updated) : null;
}

export async function resolveRequirementDuplicateRecord(
  userId: number,
  projectId: number,
  duplicateId: number,
  input: {
    action: 'merge' | 'retain_separate' | 'reject';
    mergedTitle?: string;
    mergedDescription?: string;
  }
): Promise<RequirementDuplicateRecord | null> {
  const updated = await db.transaction(async (tx) => {
    const owned = await tx.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!owned) return null;

    const dupRow = await tx.query.requirementDuplicates.findFirst({
      where: and(
        eq(requirementDuplicates.id, duplicateId),
        eq(requirementDuplicates.projectId, projectId)
      ),
    });
    if (!dupRow) return null;

    const nextStatus: DuplicateResolutionStatus =
      input.action === 'merge'
        ? 'merged'
        : input.action === 'retain_separate'
          ? 'retained_separate'
          : 'rejected';

    const [saved] = await tx
      .update(requirementDuplicates)
      .set({
        status: nextStatus,
        resolvedByUserId: userId,
        updatedAt: new Date(),
      })
      .where(eq(requirementDuplicates.id, duplicateId))
      .returning();

    if (input.action === 'merge') {
      const [primary, secondary] = await Promise.all([
        tx.query.requirements.findFirst({
          where: eq(requirements.id, dupRow.primaryRequirementId),
        }),
        tx.query.requirements.findFirst({
          where: eq(requirements.id, dupRow.duplicateRequirementId),
        }),
      ]);

      if (primary && secondary) {
        const nextTitle = input.mergedTitle ?? primary.title;
        const nextDesc =
          input.mergedDescription ??
          (secondary.description &&
          !primary.description.includes(secondary.description)
            ? `${primary.description} (Merged detail: ${secondary.description})`
            : primary.description);
        const combinedQuote =
          secondary.sourceQuote &&
          primary.sourceQuote &&
          !primary.sourceQuote.includes(secondary.sourceQuote)
            ? `${primary.sourceQuote} | ${secondary.sourceQuote}`
            : (primary.sourceQuote ?? secondary.sourceQuote);

        const nextPrimVer = (primary.version ?? 1) + 1;
        await tx
          .update(requirements)
          .set({
            title: nextTitle,
            description: nextDesc,
            sourceQuote: combinedQuote,
            version: nextPrimVer,
            dedupKey: buildDedupKey(primary.status, nextTitle),
            updatedAt: new Date(),
          })
          .where(eq(requirements.id, primary.id));

        await tx.insert(requirementVersions).values({
          requirementId: primary.id,
          projectId,
          versionNumber: nextPrimVer,
          title: nextTitle,
          description: nextDesc,
          status: primary.status,
          category: primary.category,
          approvalStatus: primary.approvalStatus,
          sourceQuote: combinedQuote,
          changedByUserId: userId,
          changedByLabel: 'Duplicate Merge',
          changeReason: `Merged duplicate requirement #${secondary.id} ("${secondary.title}")`,
          diffSummary: {
            description: { before: primary.description, after: nextDesc },
          },
        });

        // Mark secondary as 'duplicate' and link mergedIntoRequirementId (NEVER delete!)
        const nextSecVer = (secondary.version ?? 1) + 1;
        await tx
          .update(requirements)
          .set({
            status: 'duplicate',
            approvalStatus: 'rejected',
            mergedIntoRequirementId: primary.id,
            version: nextSecVer,
            dedupKey: buildDedupKey('duplicate', `${secondary.title}-${secondary.id}`),
            updatedAt: new Date(),
          })
          .where(eq(requirements.id, secondary.id));

        await tx.insert(requirementVersions).values({
          requirementId: secondary.id,
          projectId,
          versionNumber: nextSecVer,
          title: secondary.title,
          description: secondary.description,
          status: 'duplicate',
          category: secondary.category,
          approvalStatus: 'rejected',
          sourceQuote: secondary.sourceQuote,
          changedByUserId: userId,
          changedByLabel: 'Duplicate Merge',
          changeReason: `Marked duplicate of requirement #${primary.id}`,
          diffSummary: {
            status: { before: secondary.status, after: 'duplicate' },
          },
        });

        await recalculateAndPersistReadiness(tx, projectId);
      }
    }

    return saved;
  });

  return updated ? serializeDuplicate(updated) : null;
}

export async function updateDependencyApprovalRecord(
  userId: number,
  projectId: number,
  dependencyId: number,
  approvalStatus: 'ai_suggested' | 'approved' | 'rejected'
): Promise<RequirementDependencyEdgeRecord | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const [updated] = await db
    .update(requirementDependencies)
    .set({
      approvalStatus,
      isAiSuggestion: approvalStatus === 'ai_suggested',
    })
    .where(
      and(
        eq(requirementDependencies.id, dependencyId),
        eq(requirementDependencies.projectId, projectId)
      )
    )
    .returning();

  return updated ? serializeDependency(updated) : null;
}

export async function findExistingScopeChangeReport(
  userId: number,
  projectId: number,
  requestText: string
): Promise<ScopeChangeReportRecord | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const requestHash = computeContentHash(requestText);
  const existing = await db.query.scopeChangeReports.findFirst({
    where: and(
      eq(scopeChangeReports.projectId, projectId),
      eq(scopeChangeReports.requestHash, requestHash)
    ),
  });
  return existing ? serializeScopeReport(existing) : null;
}

export async function saveScopeChangeReportRecord(
  userId: number,
  projectId: number,
  requestText: string,
  verified: VerifiedScopeChangeResult
): Promise<ScopeChangeReportRecord> {
  const requestHash = computeContentHash(requestText);

  try {
    const [inserted] = await db
      .insert(scopeChangeReports)
      .values({
        projectId,
        userId,
        requestText,
        requestHash,
        newFeatureTitle: verified.newFeatureTitle,
        newFeatureDescription: verified.newFeatureDescription,
        originalScopeRefs: verified.originalScopeRefs,
        affectedRequirements: verified.affectedRequirements,
        newDependencies: verified.newDependencies,
        technicalImpact: verified.technicalImpact,
        timelineImpact: verified.timelineImpact,
        costImpact: verified.costImpact,
        risks: verified.risks,
        clarificationQuestions: verified.clarificationQuestions,
        approvalStatus: 'awaiting_review',
      })
      .onConflictDoUpdate({
        target: [scopeChangeReports.projectId, scopeChangeReports.requestHash],
        set: {
          newFeatureTitle: verified.newFeatureTitle,
          newFeatureDescription: verified.newFeatureDescription,
          originalScopeRefs: verified.originalScopeRefs,
          affectedRequirements: verified.affectedRequirements,
          newDependencies: verified.newDependencies,
          technicalImpact: verified.technicalImpact,
          timelineImpact: verified.timelineImpact,
          costImpact: verified.costImpact,
          risks: verified.risks,
          clarificationQuestions: verified.clarificationQuestions,
          updatedAt: new Date(),
        },
      })
      .returning();

    await syncProjectKnowledge(userId, projectId).catch(() => {});
    return serializeScopeReport(inserted);
  } catch (error) {
    logger.error('Database error saving scope change report', { error });
    throw new Error('Failed to save scope change analysis report.', {
      cause: error,
    });
  }
}

export async function decideScopeChangeReportRecord(
  userId: number,
  projectId: number,
  reportId: number,
  decision: 'approve' | 'reject',
  reviewNote?: string,
  addApprovedRequirement = true
): Promise<ScopeChangeReportRecord | null> {
  const updated = await db.transaction(async (tx) => {
    const owned = await tx.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      with: { brief: true },
    });
    if (!owned) return null;

    const report = await tx.query.scopeChangeReports.findFirst({
      where: and(
        eq(scopeChangeReports.id, reportId),
        eq(scopeChangeReports.projectId, projectId)
      ),
    });
    if (!report) return null;

    const nextApprovalStatus = decision === 'approve' ? 'approved' : 'rejected';
    const [saved] = await tx
      .update(scopeChangeReports)
      .set({
        approvalStatus: nextApprovalStatus,
        reviewedByUserId: userId,
        reviewNote: reviewNote ?? report.reviewNote,
        updatedAt: new Date(),
      })
      .where(eq(scopeChangeReports.id, reportId))
      .returning();

    if (decision === 'approve' && addApprovedRequirement) {
      const dedupKey = buildDedupKey('approved', report.newFeatureTitle);
      const [insertedReq] = await tx
        .insert(requirements)
        .values({
          projectId,
          status: 'approved',
          title: report.newFeatureTitle,
          description: report.newFeatureDescription,
          sourceQuote: report.requestText.slice(0, 500),
          category: 'Scope Change',
          sourceType: 'client_message',
          confidenceScore: 95,
          approvalStatus: 'approved',
          isAiSuggestion: false,
          version: 1,
          dedupKey,
        })
        .onConflictDoNothing({
          target: [requirements.projectId, requirements.dedupKey],
        })
        .returning();

      if (insertedReq) {
        await tx.insert(requirementVersions).values({
          requirementId: insertedReq.id,
          projectId,
          versionNumber: 1,
          title: insertedReq.title,
          description: insertedReq.description,
          status: 'approved',
          category: insertedReq.category,
          approvalStatus: 'approved',
          sourceQuote: insertedReq.sourceQuote,
          changedByUserId: userId,
          changedByLabel: 'Scope Change Approval',
          changeReason: reviewNote || 'Approved client scope change request',
          diffSummary: null,
        });
      }

      if (owned.brief) {
        const nextScope = [...(owned.brief.confirmedScope ?? [])];
        if (
          !nextScope.some(
            (s) => s.title.toLowerCase() === report.newFeatureTitle.toLowerCase()
          )
        ) {
          nextScope.push({
            id: `scope-chg-${report.id}`,
            title: report.newFeatureTitle,
            description: report.newFeatureDescription,
            sourceQuote: report.requestText.slice(0, 300),
            category: 'Scope Change',
            sourceType: 'confirmed',
          });
          await tx
            .update(briefs)
            .set({
              confirmedScope: nextScope,
              updatedAt: new Date(),
            })
            .where(eq(briefs.projectId, projectId));
        }
      }

      await tx.insert(briefUpdateHistory).values({
        projectId,
        meetingId: null,
        userId,
        summary: `Approved scope change: "${report.newFeatureTitle}"`,
        appliedChanges: {
          addedConfirmedScope: [
            {
              title: report.newFeatureTitle,
              sourceQuote: report.requestText.slice(0, 300),
            },
          ],
          addedUnresolvedDecisions: [],
          addedClarificationQuestions: [],
          resolvedGapIds: [],
        },
      });

      await recalculateAndPersistReadiness(tx, projectId);
    }

    return saved;
  });

  if (updated) {
    await syncProjectKnowledge(userId, projectId).catch(() => {});
  }
  return updated ? serializeScopeReport(updated) : null;
}

import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  briefs,
  briefUpdateHistory,
  clarificationQuestions,
  meetings,
  projects,
  requirementGaps,
  requirements,
  requirementVersions,
} from './schema.ts';
import {
  evaluateProjectReadiness,
  type VerifiedAnalysisPayload,
} from '../services/requirementService.ts';
import {
  generateInitialBriefFromAnalysis,
  type GeneratedBriefInput,
} from '../services/briefService.ts';
import { buildDedupKey, computeContentHash } from '../lib/dedup.ts';
import { logger } from '../lib/logger.ts';
import type {
  ClarificationPriority,
  ProjectBriefRecord,
  ProjectDetailRecord,
  ProjectSummaryRecord,
  ReadinessStatus,
  RequirementApprovalStatus,
  RequirementRecord,
  RequirementSourceType,
  RequirementStatus,
} from '../types/briefready.ts';
import type {
  GapStatus,
  RequirementGapRecord,
  RequirementGapType,
} from '../types/meetings.ts';

export class DuplicateRecordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateRecordError';
  }
}

/** Extracts a PostgreSQL error code even when wrapped inside DrizzleQueryError.cause. */
function extractPgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    if ('code' in current && typeof (current as { code?: unknown }).code === 'string') {
      return (current as { code: string }).code;
    }
    current = 'cause' in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return undefined;
}

function serializeRequirement(
  r: typeof requirements.$inferSelect
): RequirementRecord {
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

type DbExecutor = Pick<typeof db, 'select' | 'update' | 'insert' | 'delete' | 'query'>;

export async function findExistingProjectByRequest(
  userId: number,
  originalRequest: string
): Promise<ProjectDetailRecord | null> {
  const requestHash = computeContentHash(originalRequest);
  const existing = await db.query.projects.findFirst({
    where: and(
      eq(projects.userId, userId),
      eq(projects.requestHash, requestHash)
    ),
  });
  if (!existing) return null;
  return getProjectDetail(userId, existing.id);
}

function serializeBrief(row: typeof briefs.$inferSelect): ProjectBriefRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    projectTitle: row.projectTitle,
    projectOverview: row.projectOverview,
    projectObjectives: row.projectObjectives ?? [],
    confirmedScope: row.confirmedScope ?? [],
    functionalRequirements: row.functionalRequirements ?? [],
    nonFunctionalRequirements: row.nonFunctionalRequirements ?? [],
    deliverablesChecklist: row.deliverablesChecklist ?? [],
    constraintsAndResponsibilities: row.constraintsAndResponsibilities ?? [],
    unresolvedDecisions: row.unresolvedDecisions ?? [],
    clientClarificationQuestions: row.clientClarificationQuestions ?? [],
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createAnalyzedProject(
  userId: number,
  originalRequest: string,
  analysis: VerifiedAnalysisPayload
): Promise<ProjectDetailRecord> {
  const requestHash = computeContentHash(originalRequest);
  const existing = await findExistingProjectByRequest(userId, originalRequest);
  if (existing) {
    return existing;
  }

  const initialBrief = generateInitialBriefFromAnalysis(analysis);

  try {
    return await db.transaction(async (tx) => {
      const [createdProject] = await tx
        .insert(projects)
        .values({
          userId,
          title: analysis.projectTitle,
          originalRequest,
          requestHash,
          summary: analysis.summary,
          readinessStatus: analysis.readinessStatus,
          blockingDecisions: analysis.blockingDecisions,
          dependencies: analysis.dependencies,
        })
        .returning();

      const insertedRequirements =
        analysis.requirements.length > 0
          ? await tx
              .insert(requirements)
              .values(
                analysis.requirements.map((r) => ({
                  projectId: createdProject.id,
                  status: r.status,
                  title: r.title,
                  description: r.description,
                  sourceQuote: r.sourceQuote,
                  category: r.category,
                  reason: r.reason,
                  whatNeedsClarification: r.whatNeedsClarification,
                  clarificationQuestion: r.clarificationQuestion,
                  sourceType: r.status === 'missing' ? 'ai_suggestion' : 'client_message',
                  confidenceScore:
                    r.status === 'confirmed' ? 85 : r.status === 'unclear' ? 60 : 50,
                  approvalStatus:
                    r.status === 'missing' ? 'ai_suggested' : 'awaiting_review',
                  isAiSuggestion: r.status === 'missing',
                  version: 1,
                  dedupKey: buildDedupKey(r.status, r.title),
                }))
              )
              .onConflictDoNothing({
                target: [requirements.projectId, requirements.dedupKey],
              })
              .returning()
          : [];

      if (insertedRequirements.length > 0) {
        await tx.insert(requirementVersions).values(
          insertedRequirements.map((r) => ({
            requirementId: r.id,
            projectId: createdProject.id,
            versionNumber: 1,
            title: r.title,
            description: r.description,
            status: r.status,
            category: r.category,
            approvalStatus: r.approvalStatus,
            sourceQuote: r.sourceQuote,
            changedByUserId: userId,
            changedByLabel: 'Initial AI Analysis',
            changeReason: 'Initial requirement extraction',
            diffSummary: null,
          }))
        );
      }

      // Map clarification questions to matching requirement ID when titles align
      const reqByTitle = new Map<string, number>();
      for (const req of insertedRequirements) {
        reqByTitle.set(req.title.toLowerCase().trim(), req.id);
      }

      const insertedClarifications =
        analysis.clarifications.length > 0
          ? await tx
              .insert(clarificationQuestions)
              .values(
                analysis.clarifications.map((c) => {
                  const directMatch = reqByTitle.get(
                    c.relatedRequirement.toLowerCase().trim()
                  );
                  return {
                    projectId: createdProject.id,
                    requirementId: directMatch ?? null,
                    question: c.question,
                    relatedRequirement: c.relatedRequirement,
                    whyItMatters: c.whyItMatters,
                    priority: c.priority,
                    priorityReason: c.priorityReason,
                    isResolved: false,
                    clientAnswer: null,
                  };
                })
              )
              .returning()
          : [];

      const [insertedBrief] = await tx
        .insert(briefs)
        .values({
          projectId: createdProject.id,
          projectTitle: initialBrief.projectTitle,
          projectOverview: initialBrief.projectOverview,
          projectObjectives: initialBrief.projectObjectives,
          confirmedScope: initialBrief.confirmedScope,
          functionalRequirements: initialBrief.functionalRequirements,
          nonFunctionalRequirements: initialBrief.nonFunctionalRequirements,
          deliverablesChecklist: initialBrief.deliverablesChecklist,
          constraintsAndResponsibilities:
            initialBrief.constraintsAndResponsibilities,
          unresolvedDecisions: initialBrief.unresolvedDecisions,
          clientClarificationQuestions: initialBrief.clientClarificationQuestions,
        })
        .returning();

      return {
        id: createdProject.id,
        title: createdProject.title,
        originalRequest: createdProject.originalRequest,
        summary: createdProject.summary,
        readinessStatus: createdProject.readinessStatus as ReadinessStatus,
        blockingDecisions: createdProject.blockingDecisions ?? [],
        dependencies: createdProject.dependencies ?? [],
        requirements: insertedRequirements.map(serializeRequirement),
        clarifications: insertedClarifications.map((c) => ({
          id: c.id,
          projectId: c.projectId,
          requirementId: c.requirementId,
          question: c.question,
          relatedRequirement: c.relatedRequirement,
          whyItMatters: c.whyItMatters,
          priority: c.priority as 'critical' | 'important' | 'optional',
          priorityReason: c.priorityReason,
          isResolved: c.isResolved,
          clientAnswer: c.clientAnswer,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        })),
        brief: serializeBrief(insertedBrief),
        createdAt: createdProject.createdAt.toISOString(),
        updatedAt: createdProject.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    const pgCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: string }).code)
        : undefined;
    if (pgCode === '23505') {
      const deduplicated = await findExistingProjectByRequest(
        userId,
        originalRequest
      );
      if (deduplicated) return deduplicated;
    }
    logger.error('Database error saving analyzed project', { error });
    throw new Error('Failed to save your analyzed project to the database.', {
      cause: error,
    });
  }
}

export async function createManualProject(
  userId: number,
  input: { title: string; originalRequest: string; summary?: string }
): Promise<ProjectDetailRecord> {
  const emptyAnalysis: VerifiedAnalysisPayload = {
    projectTitle: input.title,
    summary:
      input.summary?.trim() ||
      'Project saved with original client request. Run AI Requirement Analysis to extract confirmed, unclear, and missing items.',
    requirements: [],
    dependencies: [],
    clarifications: [],
    readinessStatus: 'needs_clarification',
    blockingDecisions: [
      'Run requirement analysis to identify confirmed scope and blocking decisions.',
    ],
  };

  return createAnalyzedProject(userId, input.originalRequest, emptyAnalysis);
}

export async function listUserProjects(
  userId: number
): Promise<ProjectSummaryRecord[]> {
  try {
    const userProjects = await db.query.projects.findMany({
      where: eq(projects.userId, userId),
      orderBy: [desc(projects.updatedAt)],
      with: {
        requirements: true,
        clarificationQuestions: true,
      },
    });

    return userProjects.map((p) => {
      const confirmedCount = p.requirements.filter(
        (r) => r.status === 'confirmed' || r.status === 'approved'
      ).length;
      const unclearCount = p.requirements.filter(
        (r) => r.status === 'unclear'
      ).length;
      const missingCount = p.requirements.filter(
        (r) => r.status === 'missing'
      ).length;
      const unresolvedCriticalCount = p.clarificationQuestions.filter(
        (c) => c.priority === 'critical' && !c.isResolved
      ).length;

      return {
        id: p.id,
        title: p.title,
        summary: p.summary,
        readinessStatus: p.readinessStatus as ReadinessStatus,
        confirmedCount,
        unclearCount,
        missingCount,
        unresolvedCriticalCount,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database error listing user projects:', error);
    throw new Error('Failed to load your saved projects.', { cause: error });
  }
}

export async function getProjectDetail(
  userId: number,
  projectId: number
): Promise<ProjectDetailRecord | null> {
  try {
    const project = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      with: {
        requirements: true,
        clarificationQuestions: true,
        brief: true,
        briefUpdates: true,
      },
    });

    if (!project) return null;

    return {
      id: project.id,
      title: project.title,
      originalRequest: project.originalRequest,
      summary: project.summary,
      readinessStatus: project.readinessStatus as ReadinessStatus,
      blockingDecisions: project.blockingDecisions ?? [],
      dependencies: project.dependencies ?? [],
      requirements: project.requirements
        .sort((a, b) => a.id - b.id)
        .map((r) => ({
          id: r.id,
          projectId: r.projectId,
          status: r.status as 'confirmed' | 'unclear' | 'missing',
          title: r.title,
          description: r.description,
          sourceQuote: r.sourceQuote,
          category: r.category,
          reason: r.reason,
          whatNeedsClarification: r.whatNeedsClarification,
          clarificationQuestion: r.clarificationQuestion,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
      clarifications: project.clarificationQuestions
        .sort((a, b) => a.id - b.id)
        .map((c) => ({
          id: c.id,
          projectId: c.projectId,
          requirementId: c.requirementId,
          question: c.question,
          relatedRequirement: c.relatedRequirement,
          whyItMatters: c.whyItMatters,
          priority: c.priority as 'critical' | 'important' | 'optional',
          priorityReason: c.priorityReason,
          isResolved: c.isResolved,
          clientAnswer: c.clientAnswer,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        })),
      brief: project.brief ? serializeBrief(project.brief) : null,
      updateHistory: (project.briefUpdates ?? [])
        .sort((a, b) => b.appliedAt.getTime() - a.appliedAt.getTime())
        .map((h) => ({
          id: h.id,
          projectId: h.projectId,
          meetingId: h.meetingId,
          summary: h.summary,
          appliedAt: h.appliedAt.toISOString(),
        })),
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Database error loading project detail:', error);
    throw new Error('Failed to load project details.', { cause: error });
  }
}

export async function updateProjectMeta(
  userId: number,
  projectId: number,
  updates: { title?: string; summary?: string }
): Promise<ProjectDetailRecord | null> {
  try {
    const existing = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!existing) return null;

    await db
      .update(projects)
      .set({
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.summary !== undefined ? { summary: updates.summary } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    if (updates.title !== undefined) {
      await db
        .update(briefs)
        .set({ projectTitle: updates.title, updatedAt: new Date() })
        .where(eq(briefs.projectId, projectId));
    }

    return getProjectDetail(userId, projectId);
  } catch (error) {
    console.error('Database error updating project metadata:', error);
    throw new Error('Failed to update project details.', { cause: error });
  }
}

export async function deleteProject(
  userId: number,
  projectId: number
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .returning({ id: projects.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database error deleting project:', error);
    throw new Error('Failed to delete the project.', { cause: error });
  }
}

export async function getProjectBrief(
  userId: number,
  projectId: number
): Promise<ProjectBriefRecord | null> {
  try {
    const project = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      with: { brief: true },
    });
    if (!project || !project.brief) return null;
    return serializeBrief(project.brief);
  } catch (error) {
    console.error('Database error fetching project brief:', error);
    throw new Error('Failed to retrieve project brief.', { cause: error });
  }
}

export async function saveProjectBrief(
  userId: number,
  projectId: number,
  briefData: GeneratedBriefInput
): Promise<ProjectBriefRecord | null> {
  try {
    const ownedProject = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!ownedProject) return null;

    const now = new Date();
    const [saved] = await db
      .insert(briefs)
      .values({
        projectId,
        projectTitle: briefData.projectTitle,
        projectOverview: briefData.projectOverview,
        projectObjectives: briefData.projectObjectives,
        confirmedScope: briefData.confirmedScope,
        functionalRequirements: briefData.functionalRequirements,
        nonFunctionalRequirements: briefData.nonFunctionalRequirements,
        deliverablesChecklist: briefData.deliverablesChecklist,
        constraintsAndResponsibilities: briefData.constraintsAndResponsibilities,
        unresolvedDecisions: briefData.unresolvedDecisions,
        clientClarificationQuestions: briefData.clientClarificationQuestions,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: briefs.projectId,
        set: {
          projectTitle: briefData.projectTitle,
          projectOverview: briefData.projectOverview,
          projectObjectives: briefData.projectObjectives,
          confirmedScope: briefData.confirmedScope,
          functionalRequirements: briefData.functionalRequirements,
          nonFunctionalRequirements: briefData.nonFunctionalRequirements,
          deliverablesChecklist: briefData.deliverablesChecklist,
          constraintsAndResponsibilities:
            briefData.constraintsAndResponsibilities,
          unresolvedDecisions: briefData.unresolvedDecisions,
          clientClarificationQuestions: briefData.clientClarificationQuestions,
          updatedAt: now,
        },
      })
      .returning();

    // Sync title on project record without ever modifying originalRequest
    await db
      .update(projects)
      .set({
        title: briefData.projectTitle,
        updatedAt: now,
      })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    return serializeBrief(saved);
  } catch (error) {
    console.error('Database error saving project brief:', error);
    throw new Error('Failed to save brief changes.', { cause: error });
  }
}

export async function recalculateAndPersistReadiness(
  executor: DbExecutor,
  projectId: number
) {
  const [reqs, clars] = await Promise.all([
    executor
      .select({
        status: requirements.status,
        title: requirements.title,
      })
      .from(requirements)
      .where(eq(requirements.projectId, projectId)),
    executor
      .select({
        id: clarificationQuestions.id,
        priority: clarificationQuestions.priority,
        isResolved: clarificationQuestions.isResolved,
        relatedRequirement: clarificationQuestions.relatedRequirement,
        question: clarificationQuestions.question,
      })
      .from(clarificationQuestions)
      .where(eq(clarificationQuestions.projectId, projectId)),
  ]);

  const { readinessStatus, blockingDecisions } = evaluateProjectReadiness(
    reqs,
    clars
  );

  await executor
    .update(projects)
    .set({
      readinessStatus,
      blockingDecisions,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId));

  // Keep briefs.clientClarificationQuestions synchronized with live clarification_questions
  const syncedBriefQuestions = clars
    .sort((a, b) => a.id - b.id)
    .map((c, idx) => ({
      id: `brief-q-${c.id || idx + 1}`,
      question: c.question,
      relatedRequirement: c.relatedRequirement,
      priority: c.priority as ClarificationPriority,
      isResolved: c.isResolved,
    }));

  await executor
    .update(briefs)
    .set({
      clientClarificationQuestions: syncedBriefQuestions,
      updatedAt: new Date(),
    })
    .where(eq(briefs.projectId, projectId));
}

export async function updateClarificationAndRequirement(
  userId: number,
  projectId: number,
  payload: {
    clarificationId: number;
    question?: string;
    isResolved?: boolean;
    clientAnswer?: string | null;
    priority?: 'critical' | 'important' | 'optional';
    relatedRequirementUpdate?: {
      requirementId: number;
      title?: string;
      description?: string;
      status?: 'confirmed' | 'unclear' | 'missing';
    };
  }
): Promise<ProjectDetailRecord | null> {
  try {
    const updated = await db.transaction(async (tx) => {
      const ownedProject = await tx.query.projects.findFirst({
        where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      });
      if (!ownedProject) return false;

      const existingClarification =
        await tx.query.clarificationQuestions.findFirst({
          where: and(
            eq(clarificationQuestions.id, payload.clarificationId),
            eq(clarificationQuestions.projectId, projectId)
          ),
        });
      if (!existingClarification) return false;

      await tx
        .update(clarificationQuestions)
        .set({
          ...(payload.question !== undefined ? { question: payload.question } : {}),
          ...(payload.isResolved !== undefined
            ? { isResolved: payload.isResolved }
            : {}),
          ...(payload.clientAnswer !== undefined
            ? { clientAnswer: payload.clientAnswer }
            : {}),
          ...(payload.priority !== undefined
            ? { priority: payload.priority }
            : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(clarificationQuestions.id, payload.clarificationId),
            eq(clarificationQuestions.projectId, projectId)
          )
        );

      if (payload.relatedRequirementUpdate) {
        const reqUpdate = payload.relatedRequirementUpdate;
        await tx
          .update(requirements)
          .set({
            ...(reqUpdate.title !== undefined ? { title: reqUpdate.title } : {}),
            ...(reqUpdate.description !== undefined
              ? { description: reqUpdate.description }
              : {}),
            ...(reqUpdate.status !== undefined
              ? { status: reqUpdate.status }
              : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(requirements.id, reqUpdate.requirementId),
              eq(requirements.projectId, projectId)
            )
          );
      }

      await recalculateAndPersistReadiness(tx, projectId);
      return true;
    });

    if (!updated) return null;
    return getProjectDetail(userId, projectId);
  } catch (error) {
    logger.error('Database error updating clarification', { error });
    throw new Error('Failed to update clarification status.', { cause: error });
  }
}

export async function updateRequirementRecord(
  userId: number,
  projectId: number,
  requirementId: number,
  updates: {
    title?: string;
    description?: string;
    status?: RequirementStatus;
    category?: string;
    changeReason?: string;
  }
): Promise<ProjectDetailRecord | null> {
  try {
    const updatedOk = await db.transaction(async (tx) => {
      const ownedProject = await tx.query.projects.findFirst({
        where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      });
      if (!ownedProject) return false;

      const existingReq = await tx.query.requirements.findFirst({
        where: and(
          eq(requirements.id, requirementId),
          eq(requirements.projectId, projectId)
        ),
      });
      if (!existingReq) return false;

      const nextTitle = updates.title ?? existingReq.title;
      const nextDescription = updates.description ?? existingReq.description;
      const nextStatus = updates.status ?? existingReq.status;
      const nextCategory = updates.category ?? existingReq.category;
      const nextVersion = (existingReq.version ?? 1) + 1;
      const nextApprovalStatus =
        nextStatus === 'approved'
          ? 'approved'
          : nextStatus === 'rejected'
            ? 'rejected'
            : existingReq.approvalStatus;

      const diffSummary: Record<string, { before: unknown; after: unknown }> = {};
      if (nextTitle !== existingReq.title) {
        diffSummary.title = { before: existingReq.title, after: nextTitle };
      }
      if (nextDescription !== existingReq.description) {
        diffSummary.description = {
          before: existingReq.description,
          after: nextDescription,
        };
      }
      if (nextStatus !== existingReq.status) {
        diffSummary.status = { before: existingReq.status, after: nextStatus };
      }
      if (nextCategory !== existingReq.category) {
        diffSummary.category = { before: existingReq.category, after: nextCategory };
      }

      await tx
        .update(requirements)
        .set({
          ...(updates.title !== undefined ? { title: updates.title } : {}),
          ...(updates.description !== undefined
            ? { description: updates.description }
            : {}),
          ...(updates.status !== undefined ? { status: updates.status } : {}),
          ...(updates.category !== undefined
            ? { category: updates.category }
            : {}),
          approvalStatus: nextApprovalStatus,
          version: nextVersion,
          dedupKey: buildDedupKey(nextStatus, nextTitle),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(requirements.id, requirementId),
            eq(requirements.projectId, projectId)
          )
        );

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
          versionNumber: existingReq.version ?? 1,
          title: existingReq.title,
          description: existingReq.description,
          status: existingReq.status,
          category: existingReq.category,
          approvalStatus: existingReq.approvalStatus,
          sourceQuote: existingReq.sourceQuote,
          changedByUserId: userId,
          changedByLabel: 'Initial Record Snapshot',
          changeReason: 'Preserved baseline before revision',
          diffSummary: null,
          createdAt: existingReq.createdAt,
        });
      }

      await tx.insert(requirementVersions).values({
        requirementId,
        projectId,
        versionNumber: nextVersion,
        title: nextTitle,
        description: nextDescription,
        status: nextStatus,
        category: nextCategory,
        approvalStatus: nextApprovalStatus,
        sourceQuote: existingReq.sourceQuote,
        changedByUserId: userId,
        changedByLabel: 'Workspace User',
        changeReason: updates.changeReason ?? 'Requirement edited',
        diffSummary: Object.keys(diffSummary).length > 0 ? diffSummary : null,
      });

      await tx
        .update(projects)
        .set({ intelligenceHash: null })
        .where(eq(projects.id, projectId));

      await recalculateAndPersistReadiness(tx, projectId);
      return true;
    });

    if (!updatedOk) return null;
    return getProjectDetail(userId, projectId);
  } catch (error) {
    if (extractPgErrorCode(error) === '23505') {
      throw new DuplicateRecordError(
        'A requirement with this title and status already exists in this project.'
      );
    }
    logger.error('Database error updating requirement', { error });
    throw new Error('Failed to update requirement.', { cause: error });
  }
}

export async function listProjectRequirements(
  userId: number,
  projectId: number,
  statusFilter?: RequirementStatus
): Promise<RequirementRecord[] | null> {
  const ownedProject = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!ownedProject) return null;

  const whereClause = statusFilter
    ? and(
        eq(requirements.projectId, projectId),
        eq(requirements.status, statusFilter)
      )
    : eq(requirements.projectId, projectId);

  const rows = await db
    .select()
    .from(requirements)
    .where(whereClause)
    .orderBy(requirements.id);

  return rows.map(serializeRequirement);
}

export async function getProjectRequirementById(
  userId: number,
  projectId: number,
  requirementId: number
): Promise<RequirementRecord | null> {
  const ownedProject = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!ownedProject) return null;

  const row = await db.query.requirements.findFirst({
    where: and(
      eq(requirements.id, requirementId),
      eq(requirements.projectId, projectId)
    ),
  });
  return row ? serializeRequirement(row) : null;
}

export async function createProjectRequirement(
  userId: number,
  projectId: number,
  input: {
    title: string;
    description: string;
    status: RequirementStatus;
    category: string;
    sourceQuote?: string | null;
    reason?: string | null;
    whatNeedsClarification?: string | null;
    clarificationQuestion?: string | null;
    sourceType?: RequirementSourceType;
    sourceAuthor?: string | null;
    sourceLocation?: string | null;
  }
): Promise<{ project: ProjectDetailRecord; requirement: RequirementRecord } | null> {
  try {
    const createdId = await db.transaction(async (tx) => {
      const ownedProject = await tx.query.projects.findFirst({
        where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      });
      if (!ownedProject) return null;

      const dedupKey = buildDedupKey(input.status, input.title);
      const approvalStatus =
        input.status === 'approved'
          ? 'approved'
          : input.status === 'rejected'
            ? 'rejected'
            : input.sourceType === 'ai_suggestion'
              ? 'ai_suggested'
              : 'awaiting_review';
      const [inserted] = await tx
        .insert(requirements)
        .values({
          projectId,
          status: input.status,
          title: input.title,
          description: input.description,
          sourceQuote:
            input.status === 'missing' ? null : (input.sourceQuote ?? null),
          category: input.category,
          reason: input.reason ?? null,
          whatNeedsClarification: input.whatNeedsClarification ?? null,
          clarificationQuestion: input.clarificationQuestion ?? null,
          sourceType: input.sourceType ?? 'manual',
          sourceAuthor: input.sourceAuthor ?? null,
          sourceLocation: input.sourceLocation ?? null,
          confidenceScore: input.sourceQuote ? 85 : 70,
          approvalStatus,
          isAiSuggestion: input.sourceType === 'ai_suggestion',
          version: 1,
          dedupKey,
        })
        .returning();

      await tx.insert(requirementVersions).values({
        requirementId: inserted.id,
        projectId,
        versionNumber: 1,
        title: inserted.title,
        description: inserted.description,
        status: inserted.status,
        category: inserted.category,
        approvalStatus: inserted.approvalStatus,
        sourceQuote: inserted.sourceQuote,
        changedByUserId: userId,
        changedByLabel: 'Workspace User',
        changeReason: 'Requirement created',
        diffSummary: null,
      });

      await tx
        .update(projects)
        .set({ intelligenceHash: null })
        .where(eq(projects.id, projectId));

      await recalculateAndPersistReadiness(tx, projectId);
      return inserted;
    });

    if (!createdId) return null;
    const project = await getProjectDetail(userId, projectId);
    if (!project) return null;
    return {
      project,
      requirement: serializeRequirement(createdId),
    };
  } catch (error) {
    if (extractPgErrorCode(error) === '23505') {
      throw new DuplicateRecordError(
        'A requirement with this title and status already exists in this project.'
      );
    }
    logger.error('Database error creating requirement', { error });
    throw new Error('Failed to create requirement.', { cause: error });
  }
}

export async function deleteProjectRequirement(
  userId: number,
  projectId: number,
  requirementId: number
): Promise<ProjectDetailRecord | null> {
  try {
    const deletedOk = await db.transaction(async (tx) => {
      const ownedProject = await tx.query.projects.findFirst({
        where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      });
      if (!ownedProject) return false;

      const deleted = await tx
        .delete(requirements)
        .where(
          and(
            eq(requirements.id, requirementId),
            eq(requirements.projectId, projectId)
          )
        )
        .returning({ id: requirements.id });

      if (deleted.length === 0) return false;

      await recalculateAndPersistReadiness(tx, projectId);
      return true;
    });

    if (!deletedOk) return null;
    return getProjectDetail(userId, projectId);
  } catch (error) {
    logger.error('Database error deleting requirement', { error });
    throw new Error('Failed to delete requirement.', { cause: error });
  }
}

export interface ProjectMeetingGapRecord extends RequirementGapRecord {
  meetingTitle: string;
  meetingDate: string;
}

export async function listProjectGaps(
  userId: number,
  projectId: number
): Promise<ProjectMeetingGapRecord[] | null> {
  const ownedProject = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!ownedProject) return null;

  const projectMeetings = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      meetingDate: meetings.meetingDate,
    })
    .from(meetings)
    .where(and(eq(meetings.userId, userId), eq(meetings.projectId, projectId)));

  if (projectMeetings.length === 0) return [];

  const meetingMeta = new Map(projectMeetings.map((m) => [m.id, m]));
  const meetingIds = projectMeetings.map((m) => m.id);

  const gapRows = await db
    .select()
    .from(requirementGaps)
    .where(inArray(requirementGaps.meetingId, meetingIds))
    .orderBy(desc(requirementGaps.createdAt));

  return gapRows.map((g) => {
    const m = meetingMeta.get(g.meetingId);
    return {
      id: g.id,
      meetingId: g.meetingId,
      meetingTitle: m?.title ?? 'Meeting',
      meetingDate: m?.meetingDate ?? '',
      gapType: g.gapType as RequirementGapType,
      title: g.title,
      description: g.description,
      existingBriefReference: g.existingBriefReference,
      meetingEvidence: g.meetingEvidence,
      recommendedAction: g.recommendedAction,
      severity: g.severity as ClarificationPriority,
      status: g.status as GapStatus,
      createdAt: g.createdAt.toISOString(),
    };
  });
}

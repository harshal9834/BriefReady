import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  briefs,
  clarificationQuestions,
  projects,
  requirements,
} from './schema.ts';
import {
  evaluateProjectReadiness,
  type VerifiedAnalysisPayload,
} from '../services/requirementService.ts';
import {
  generateInitialBriefFromAnalysis,
  type GeneratedBriefInput,
} from '../services/briefService.ts';
import type {
  ProjectBriefRecord,
  ProjectDetailRecord,
  ProjectSummaryRecord,
  ReadinessStatus,
} from '../types/briefready.ts';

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
  const initialBrief = generateInitialBriefFromAnalysis(analysis);

  try {
    return await db.transaction(async (tx) => {
      const [createdProject] = await tx
        .insert(projects)
        .values({
          userId,
          title: analysis.projectTitle,
          originalRequest,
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
                }))
              )
              .returning()
          : [];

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
        requirements: insertedRequirements.map((r) => ({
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
    console.error('Database error saving analyzed project:', error);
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
        (r) => r.status === 'confirmed'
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

async function recalculateAndPersistReadiness(projectId: number) {
  const [reqs, clars] = await Promise.all([
    db
      .select({
        status: requirements.status,
        title: requirements.title,
      })
      .from(requirements)
      .where(eq(requirements.projectId, projectId)),
    db
      .select({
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

  await db
    .update(projects)
    .set({
      readinessStatus,
      blockingDecisions,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId));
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
    const ownedProject = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!ownedProject) return null;

    const existingClarification = await db.query.clarificationQuestions.findFirst({
      where: and(
        eq(clarificationQuestions.id, payload.clarificationId),
        eq(clarificationQuestions.projectId, projectId)
      ),
    });
    if (!existingClarification) return null;

    await db
      .update(clarificationQuestions)
      .set({
        ...(payload.question !== undefined ? { question: payload.question } : {}),
        ...(payload.isResolved !== undefined
          ? { isResolved: payload.isResolved }
          : {}),
        ...(payload.clientAnswer !== undefined
          ? { clientAnswer: payload.clientAnswer }
          : {}),
        ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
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
      await db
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

    await recalculateAndPersistReadiness(projectId);
    return getProjectDetail(userId, projectId);
  } catch (error) {
    console.error('Database error updating clarification:', error);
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
    status?: 'confirmed' | 'unclear' | 'missing';
    category?: string;
  }
): Promise<ProjectDetailRecord | null> {
  try {
    const ownedProject = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!ownedProject) return null;

    const updated = await db
      .update(requirements)
      .set({
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.description !== undefined
          ? { description: updates.description }
          : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.category !== undefined ? { category: updates.category } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(requirements.id, requirementId),
          eq(requirements.projectId, projectId)
        )
      )
      .returning({ id: requirements.id });

    if (updated.length === 0) return null;

    await recalculateAndPersistReadiness(projectId);
    return getProjectDetail(userId, projectId);
  } catch (error) {
    console.error('Database error updating requirement:', error);
    throw new Error('Failed to update requirement.', { cause: error });
  }
}

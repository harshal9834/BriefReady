import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  briefs,
  briefUpdateHistory,
  clarificationQuestions,
  meetingActionItems,
  meetingAnalyses,
  meetingRequirements,
  meetings,
  meetingTranscripts,
  projectActivityEvents,
  projectDecisionHistory,
  projectDecisions,
  projectKnowledgeItems,
  projectKnowledgeLinks,
  projects,
  requirementConflicts,
  requirementDependencies,
  requirementGaps,
  requirements,
  requirementVersions,
  scopeChangeReports,
} from './schema.ts';
import { buildDedupKey } from '../lib/dedup.ts';
import { logger } from '../lib/logger.ts';
import {
  answerProjectKnowledgeQueryWithGroq,
  extractKnowledgeFromDocumentWithGroq,
  resolveActionItemDeadline,
} from '../services/projectKnowledgeService.ts';
import type { GroqClientLike } from '../services/groqService.ts';
import type {
  ActionItemPriority,
  ActionItemStatus,
  ActivityEventType,
  DecisionStatus,
  DecisionType,
  KnowledgeGraphRelationType,
  KnowledgeSourceType,
  ProjectActionItemRecord,
  ProjectActivityEventRecord,
  ProjectDecisionHistoryRecord,
  ProjectDecisionRecord,
  ProjectKnowledgeBundle,
  ProjectKnowledgeItemRecord,
  ProjectKnowledgeLinkRecord,
  ProjectKnowledgeSearchResult,
} from '../types/knowledge.ts';

function serializeKnowledgeItem(
  row: typeof projectKnowledgeItems.$inferSelect
): ProjectKnowledgeItemRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    sourceType: row.sourceType as KnowledgeSourceType,
    sourceRecordId: row.sourceRecordId ?? null,
    title: row.title,
    content: row.content,
    sourceQuote: row.sourceQuote ?? null,
    sourceAuthor: row.sourceAuthor ?? null,
    sourceLocation: row.sourceLocation ?? null,
    approvalStatus: row.approvalStatus,
    isAiSuggestion: row.isAiSuggestion,
    confidenceScore: row.confidenceScore,
    metadata: (row.metadataJson ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeKnowledgeLink(
  row: typeof projectKnowledgeLinks.$inferSelect
): ProjectKnowledgeLinkRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    sourceKind: row.sourceKind,
    sourceId: row.sourceId ?? null,
    sourceLabel: row.sourceLabel,
    relationType: row.relationType as KnowledgeGraphRelationType,
    targetKind: row.targetKind,
    targetId: row.targetId ?? null,
    targetLabel: row.targetLabel,
    isAiSuggestion: row.isAiSuggestion,
    approvalStatus: row.approvalStatus as 'ai_suggested' | 'approved' | 'rejected',
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeDecision(
  row: typeof projectDecisions.$inferSelect,
  reqTitleMap: Map<number, string>
): ProjectDecisionRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    decisionType: row.decisionType as DecisionType,
    status: row.status as DecisionStatus,
    relatedRequirementId: row.relatedRequirementId ?? null,
    relatedRequirementTitle:
      row.relatedRequirementId !== null
        ? (reqTitleMap.get(row.relatedRequirementId) ?? null)
        : null,
    sourceType: row.sourceType,
    sourceMeetingId: row.sourceMeetingId ?? null,
    sourceRef: row.sourceRef,
    sourceQuote: row.sourceQuote ?? null,
    decisionMaker: row.decisionMaker ?? null,
    reason: row.reason ?? null,
    supersededByDecisionId: row.supersededByDecisionId ?? null,
    version: row.version,
    isAiSuggestion: row.isAiSuggestion,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeDecisionHistory(
  row: typeof projectDecisionHistory.$inferSelect
): ProjectDecisionHistoryRecord {
  return {
    id: row.id,
    decisionId: row.decisionId,
    projectId: row.projectId,
    versionNumber: row.versionNumber,
    title: row.title,
    description: row.description,
    status: row.status as DecisionStatus,
    reason: row.reason ?? null,
    changedByLabel: row.changedByLabel ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeActionItem(
  row: typeof meetingActionItems.$inferSelect,
  meetingMetaMap: Map<number, { title: string; date: string }>,
  reqTitleMap: Map<number, string>
): ProjectActionItemRecord {
  const mInfo =
    row.meetingId !== null ? meetingMetaMap.get(row.meetingId) : undefined;
  return {
    id: row.id,
    projectId: row.projectId ?? 0,
    meetingId: row.meetingId ?? null,
    meetingTitle: mInfo?.title ?? null,
    meetingDate: mInfo?.date ?? null,
    requirementId: row.requirementId ?? null,
    requirementTitle:
      row.requirementId !== null ? (reqTitleMap.get(row.requirementId) ?? null) : null,
    task: row.task,
    owner: row.owner ?? null,
    deadline: row.deadline ?? null,
    dueDateIso: row.dueDateIso ?? null,
    needsDeadlineClarification: row.needsDeadlineClarification ?? false,
    priority: (row.priority as ActionItemPriority) || 'medium',
    status: (row.status as ActionItemStatus) || 'pending',
    evidenceQuote: row.evidenceQuote ?? null,
    speaker: row.speaker ?? null,
    timestamp: row.timestamp ?? null,
    isAiSuggestion: row.isAiSuggestion ?? true,
    createdAt: row.createdAt.toISOString(),
    updatedAt: (row.updatedAt ?? row.createdAt).toISOString(),
  };
}

function serializeActivityEvent(
  row: typeof projectActivityEvents.$inferSelect
): ProjectActivityEventRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    eventType: row.eventType as ActivityEventType,
    title: row.title,
    description: row.description ?? null,
    actorLabel: row.actorLabel ?? null,
    sourceType: row.sourceType ?? null,
    relatedEntityKind: row.relatedEntityKind ?? null,
    relatedEntityId: row.relatedEntityId ?? null,
    occurredAt: row.occurredAt.toISOString(),
  };
}

export const KNOWLEDGE_BATCH_SIZE = 100;

export function chunkArray<T>(
  items: T[],
  chunkSize = KNOWLEDGE_BATCH_SIZE
): T[][] {
  if (items.length === 0) return [];
  const size = Math.max(1, chunkSize);
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function insertActivityEventIgnoreDup(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  input: {
    projectId: number;
    eventType: ActivityEventType;
    title: string;
    description?: string | null;
    actorLabel?: string | null;
    sourceType?: string | null;
    relatedEntityKind?: string | null;
    relatedEntityId?: number | null;
    dedupKey: string;
    occurredAt?: Date;
  }
) {
  await tx
    .insert(projectActivityEvents)
    .values({
      projectId: input.projectId,
      eventType: input.eventType,
      title: input.title.slice(0, 300),
      description: input.description ?? null,
      actorLabel: input.actorLabel ?? null,
      sourceType: input.sourceType ?? null,
      relatedEntityKind: input.relatedEntityKind ?? null,
      relatedEntityId: input.relatedEntityId ?? null,
      dedupKey: input.dedupKey,
      occurredAt: input.occurredAt ?? new Date(),
    })
    .onConflictDoNothing({
      target: [projectActivityEvents.projectId, projectActivityEvents.dedupKey],
    });
}

type PendingKnowledgeItem = {
  projectId: number;
  sourceType: KnowledgeSourceType;
  sourceRecordId: number | null;
  title: string;
  content: string;
  sourceQuote: string | null;
  sourceAuthor: string | null;
  sourceLocation: string | null;
  approvalStatus: string;
  isAiSuggestion: boolean;
  confidenceScore: number;
  metadataJson: Record<string, unknown>;
  dedupKey: string;
  createdAt: Date;
  updatedAt: Date;
};

type PendingKnowledgeLink = {
  projectId: number;
  sourceKind: string;
  sourceId: number | null;
  sourceLabel: string;
  relationType: KnowledgeGraphRelationType;
  targetKind: string;
  targetId: number | null;
  targetLabel: string;
  isAiSuggestion: boolean;
  approvalStatus: 'ai_suggested' | 'approved' | 'rejected';
  dedupKey: string;
};

type PendingDecisionRow = {
  projectId: number;
  title: string;
  description: string;
  decisionType: DecisionType;
  status: DecisionStatus;
  relatedRequirementId: number | null;
  sourceType: string;
  sourceMeetingId: number | null;
  sourceRef: string;
  sourceQuote: string | null;
  decisionMaker: string | null;
  reason: string | null;
  isAiSuggestion: boolean;
  dedupKey: string;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type PendingActivityEvent = {
  projectId: number;
  eventType: ActivityEventType;
  title: string;
  description: string | null;
  actorLabel: string | null;
  sourceType: string | null;
  relatedEntityKind: string | null;
  relatedEntityId: number | null;
  dedupKey: string;
  occurredAt: Date;
};

function knowledgeItemNeedsUpdate(
  existing: typeof projectKnowledgeItems.$inferSelect,
  candidate: PendingKnowledgeItem
): boolean {
  return (
    existing.title !== candidate.title ||
    existing.content !== candidate.content ||
    (existing.sourceQuote ?? null) !== candidate.sourceQuote ||
    (existing.sourceAuthor ?? null) !== candidate.sourceAuthor ||
    (existing.sourceLocation ?? null) !== candidate.sourceLocation ||
    existing.approvalStatus !== candidate.approvalStatus ||
    existing.isAiSuggestion !== candidate.isAiSuggestion ||
    existing.confidenceScore !== candidate.confidenceScore
  );
}

/**
 * Concurrency-safe, batched single-transaction synchronization and knowledge bundle builder.
 * Uses pg_advisory_xact_lock per project, 1 single lateral-join read, in-memory diffing,
 * and chunked multi-row SQL batches (KNOWLEDGE_BATCH_SIZE = 100) skipping unchanged rows.
 */
async function runBatchedProjectKnowledgeSync<TReturnBundle extends boolean>(
  userId: number,
  projectId: number,
  options: {
    returnBundle: TReturnBundle;
    filterSourceType?: KnowledgeSourceType;
  }
): Promise<TReturnBundle extends true ? ProjectKnowledgeBundle | null : boolean> {
  const result = await db.transaction(async (tx) => {
    // Serialize concurrent syncs for the same project within PostgreSQL
    await tx.execute(sql`SELECT pg_advisory_xact_lock(4000, ${projectId})`);

    const projectRow = await tx.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
      with: {
        requirements: true,
        requirementVersions: true,
        clarificationQuestions: true,
        brief: true,
        briefUpdates: true,
        conflicts: true,
        dependencyEdges: true,
        scopeChangeReports: true,
        knowledgeItems: true,
        knowledgeLinks: true,
        decisions: true,
        activityEvents: true,
        actionItems: true,
        meetings: {
          with: {
            transcript: true,
            analysis: true,
            requirements: true,
            gaps: true,
            actionItems: true,
          },
        },
      },
    });

    if (!projectRow) {
      return null;
    }

    const projReqs = projectRow.requirements;
    const projReqVersions = projectRow.requirementVersions;
    const projClars = projectRow.clarificationQuestions;
    const projBrief = projectRow.brief;
    const projBriefHistory = projectRow.briefUpdates;
    const projConflicts = projectRow.conflicts;
    const projDeps = projectRow.dependencyEdges;
    const projScopes = projectRow.scopeChangeReports;
    const projMeetings = projectRow.meetings.filter((m) => m.userId === userId);

    const reqByTitleLower = new Map(
      projReqs.map((r) => [r.title.trim().toLowerCase(), r])
    );

    const now = new Date();
    const desiredItemsMap = new Map<string, PendingKnowledgeItem>();
    const desiredLinksMap = new Map<string, PendingKnowledgeLink>();
    const desiredDecisionsMap = new Map<string, PendingDecisionRow>();
    const desiredEventsMap = new Map<string, PendingActivityEvent>();

    const queueItem = (item: Omit<PendingKnowledgeItem, 'updatedAt'> & { updatedAt?: Date }) => {
      desiredItemsMap.set(item.dedupKey, {
        ...item,
        title: item.title.slice(0, 300),
        updatedAt: item.updatedAt ?? now,
      });
    };

    const queueLink = (
      input: Omit<PendingKnowledgeLink, 'dedupKey' | 'projectId'>
    ) => {
      const dedupKey = buildDedupKey(
        'link',
        input.sourceKind,
        String(input.sourceId ?? input.sourceLabel),
        input.relationType,
        input.targetKind,
        String(input.targetId ?? input.targetLabel)
      );
      if (!desiredLinksMap.has(dedupKey)) {
        desiredLinksMap.set(dedupKey, {
          projectId,
          ...input,
          sourceLabel: input.sourceLabel.slice(0, 240),
          targetLabel: input.targetLabel.slice(0, 240),
          dedupKey,
        });
      }
    };

    const queueDecision = (dec: Omit<PendingDecisionRow, 'projectId'>) => {
      if (!desiredDecisionsMap.has(dec.dedupKey)) {
        desiredDecisionsMap.set(dec.dedupKey, {
          projectId,
          ...dec,
        });
      }
    };

    const queueEvent = (evt: Omit<PendingActivityEvent, 'projectId'>) => {
      if (!desiredEventsMap.has(evt.dedupKey)) {
        desiredEventsMap.set(evt.dedupKey, {
          projectId,
          ...evt,
          title: evt.title.slice(0, 300),
        });
      }
    };

    // 1. Original Client Request & Project Creation
    queueItem({
      projectId,
      sourceType: 'client_request',
      sourceRecordId: projectRow.id,
      title: `Original Client Request: ${projectRow.title}`,
      content: projectRow.originalRequest,
      sourceQuote: projectRow.originalRequest.slice(0, 500),
      sourceAuthor: projectRow.clientName || 'Client',
      sourceLocation: 'Initial Project Request',
      approvalStatus: 'approved',
      isAiSuggestion: false,
      confidenceScore: 100,
      metadataJson: {
        readinessStatus: projectRow.readinessStatus,
        targetTimeline: projectRow.targetTimeline,
        budgetInfo: projectRow.budgetInfo,
      },
      dedupKey: buildDedupKey('client_request', String(projectRow.id)),
      createdAt: projectRow.createdAt,
    });

    queueEvent({
      eventType: 'project_created',
      title: `Project created: ${projectRow.title}`,
      description: projectRow.summary,
      actorLabel: projectRow.clientName || 'Workspace Owner',
      sourceType: 'client_request',
      relatedEntityKind: 'project',
      relatedEntityId: projectRow.id,
      dedupKey: buildDedupKey('event', 'project_created', String(projectRow.id)),
      occurredAt: projectRow.createdAt,
    });

    // 2. Requirements & Versions
    for (const req of projReqs) {
      queueItem({
        projectId,
        sourceType: 'requirement',
        sourceRecordId: req.id,
        title: req.title,
        content: `[${req.status.toUpperCase()} · ${req.category}] ${req.description}`,
        sourceQuote: req.sourceQuote,
        sourceAuthor: req.sourceAuthor || 'Client',
        sourceLocation: req.sourceLocation || req.sourceType,
        approvalStatus: req.approvalStatus,
        isAiSuggestion: req.isAiSuggestion,
        confidenceScore: req.confidenceScore,
        metadataJson: {
          requirementId: req.id,
          status: req.status,
          category: req.category,
          version: req.version,
        },
        dedupKey: buildDedupKey('requirement', String(req.id)),
        createdAt: req.createdAt,
      });

      queueEvent({
        eventType: 'requirement_extracted',
        title: `Requirement recorded (${req.status}): ${req.title}`,
        description: req.description,
        actorLabel: req.sourceAuthor || 'BriefReady AI',
        sourceType: req.sourceType,
        relatedEntityKind: 'requirement',
        relatedEntityId: req.id,
        dedupKey: buildDedupKey('event', 'req_extracted', String(req.id)),
        occurredAt: req.createdAt,
      });

      if (req.approvalStatus === 'approved') {
        queueEvent({
          eventType: 'requirement_approved',
          title: `Requirement approved: ${req.title}`,
          description: `Confirmed in project scope (v${req.version})`,
          actorLabel: 'Authorized User',
          sourceType: 'human_review',
          relatedEntityKind: 'requirement',
          relatedEntityId: req.id,
          dedupKey: buildDedupKey('event', 'req_approved', String(req.id), `v${req.version}`),
          occurredAt: req.updatedAt,
        });
      } else if (req.approvalStatus === 'rejected') {
        queueEvent({
          eventType: 'requirement_rejected',
          title: `Requirement rejected: ${req.title}`,
          description: 'Marked rejected during human review',
          actorLabel: 'Authorized User',
          sourceType: 'human_review',
          relatedEntityKind: 'requirement',
          relatedEntityId: req.id,
          dedupKey: buildDedupKey('event', 'req_rejected', String(req.id), `v${req.version}`),
          occurredAt: req.updatedAt,
        });
      }
    }

    for (const ver of projReqVersions) {
      if (ver.versionNumber > 1) {
        queueEvent({
          eventType: 'requirement_updated',
          title: `Requirement updated to v${ver.versionNumber}: ${ver.title}`,
          description: ver.changeReason || 'Requirement revision recorded',
          actorLabel: ver.changedByLabel || 'Workspace User',
          sourceType: 'version_history',
          relatedEntityKind: 'requirement',
          relatedEntityId: ver.requirementId,
          dedupKey: buildDedupKey(
            'event',
            'req_ver',
            String(ver.requirementId),
            String(ver.versionNumber)
          ),
          occurredAt: ver.createdAt,
        });
      }
    }

    // 3. Dependency Graph Links
    for (const dep of projDeps) {
      queueLink({
        sourceKind: 'requirement',
        sourceId: dep.parentRequirementId,
        sourceLabel: dep.parentTitle,
        relationType:
          dep.dependencyType === 'depends_on' ? 'depends_on' : 'related_to',
        targetKind: 'requirement',
        targetId: dep.dependentRequirementId,
        targetLabel: dep.dependentTitle,
        isAiSuggestion: dep.isAiSuggestion,
        approvalStatus:
          (dep.approvalStatus as 'ai_suggested' | 'approved' | 'rejected') ||
          'ai_suggested',
      });
    }

    // 4. Clarifications
    for (const clar of projClars) {
      queueItem({
        projectId,
        sourceType: 'clarification',
        sourceRecordId: clar.id,
        title: clar.question,
        content: clar.clientAnswer
          ? `Answer: ${clar.clientAnswer} (Related: ${clar.relatedRequirement})`
          : `Pending Clarification (${clar.priority}) — ${clar.whyItMatters}`,
        sourceQuote: clar.clientAnswer,
        sourceAuthor: clar.clientAnswer ? 'Client' : 'BriefReady AI',
        sourceLocation: `Clarification #${clar.id}`,
        approvalStatus: clar.isResolved ? 'approved' : 'awaiting_review',
        isAiSuggestion: !clar.isResolved,
        confidenceScore: clar.isResolved ? 95 : 70,
        metadataJson: {
          priority: clar.priority,
          relatedRequirement: clar.relatedRequirement,
          isResolved: clar.isResolved,
        },
        dedupKey: buildDedupKey('clarification', String(clar.id)),
        createdAt: clar.createdAt,
      });

      const matchedReq = reqByTitleLower.get(
        clar.relatedRequirement.trim().toLowerCase()
      );
      if (matchedReq) {
        queueLink({
          sourceKind: 'requirement',
          sourceId: matchedReq.id,
          sourceLabel: matchedReq.title,
          relationType: 'clarified_by',
          targetKind: 'clarification',
          targetId: clar.id,
          targetLabel: clar.question,
          isAiSuggestion: !clar.isResolved,
          approvalStatus: clar.isResolved ? 'approved' : 'ai_suggested',
        });
      }

      if (clar.isResolved && clar.clientAnswer) {
        queueEvent({
          eventType: 'clarification_received',
          title: `Clarification answered: ${clar.relatedRequirement}`,
          description: clar.clientAnswer,
          actorLabel: 'Client / Freelancer',
          sourceType: 'clarification',
          relatedEntityKind: 'clarification',
          relatedEntityId: clar.id,
          dedupKey: buildDedupKey('event', 'clar_resolved', String(clar.id)),
          occurredAt: clar.updatedAt,
        });
      }
    }

    // 5. Brief & Brief History
    if (projBrief) {
      const scopeTitles = (projBrief.confirmedScope ?? []).map((s) => s.title);
      queueItem({
        projectId,
        sourceType: 'brief',
        sourceRecordId: projBrief.id,
        title: `Project Brief: ${projBrief.projectTitle}`,
        content: `${projBrief.projectOverview}\nConfirmed scope items: ${scopeTitles.join(', ') || 'None yet'}`,
        sourceQuote: null,
        sourceAuthor: 'Project Brief',
        sourceLocation: 'Project Brief Document',
        approvalStatus: 'approved',
        isAiSuggestion: false,
        confidenceScore: 95,
        metadataJson: { confirmedScopeCount: scopeTitles.length },
        dedupKey: buildDedupKey('brief', String(projBrief.id)),
        createdAt: projBrief.updatedAt,
      });
    }

    for (const hist of projBriefHistory) {
      queueEvent({
        eventType: 'decision_updated',
        title: 'Project brief updated',
        description: hist.summary,
        actorLabel: 'Authorized User',
        sourceType: 'brief',
        relatedEntityKind: 'brief_update',
        relatedEntityId: hist.id,
        dedupKey: buildDedupKey('event', 'brief_update', String(hist.id)),
        occurredAt: hist.appliedAt,
      });
    }

    // 6. Conflicts -> Decisions & Links
    for (const conflict of projConflicts) {
      const decStatus: DecisionStatus =
        conflict.resolutionStatus === 'open'
          ? 'pending'
          : conflict.resolutionStatus === 'dismissed'
            ? 'rejected'
            : 'approved';

      queueDecision({
        title: `Resolve conflict: ${conflict.sourceALabel} vs ${conflict.sourceBLabel}`,
        description: conflict.explanation,
        decisionType: 'conflict_resolution',
        status: decStatus,
        relatedRequirementId: conflict.requirementAId,
        sourceType: 'conflict_detection',
        sourceMeetingId: null,
        sourceRef: `${conflict.sourceALabel} vs ${conflict.sourceBLabel}`,
        sourceQuote: conflict.sourceBQuote || conflict.sourceAQuote,
        decisionMaker: null,
        reason: conflict.resolutionNote,
        isAiSuggestion: conflict.resolutionStatus === 'open',
        dedupKey: buildDedupKey('decision_conflict', String(conflict.id)),
        decidedAt: conflict.resolutionStatus === 'open' ? null : conflict.updatedAt,
        createdAt: conflict.createdAt,
        updatedAt: conflict.updatedAt,
      });

      queueLink({
        sourceKind: 'requirement',
        sourceId: conflict.requirementAId,
        sourceLabel: conflict.sourceALabel,
        relationType: 'conflicts_with',
        targetKind: 'requirement',
        targetId: conflict.requirementBId,
        targetLabel: conflict.sourceBLabel,
        isAiSuggestion: conflict.resolutionStatus === 'open',
        approvalStatus:
          conflict.resolutionStatus === 'open' ? 'ai_suggested' : 'approved',
      });
    }

    // 7. Scope Changes -> Items, Decisions, Events & Links
    for (const sc of projScopes) {
      queueItem({
        projectId,
        sourceType: 'scope_change',
        sourceRecordId: sc.id,
        title: `Scope Change: ${sc.newFeatureTitle}`,
        content: `${sc.newFeatureDescription}\nRequest: ${sc.requestText}\nTechnical impact: ${sc.technicalImpact}\nTimeline impact: ${sc.timelineImpact}\nCost impact: ${sc.costImpact}`,
        sourceQuote: sc.requestText.slice(0, 500),
        sourceAuthor: 'Client Scope Request',
        sourceLocation: `Scope Change #${sc.id}`,
        approvalStatus: sc.approvalStatus,
        isAiSuggestion: sc.approvalStatus === 'awaiting_review',
        confidenceScore: 90,
        metadataJson: { affectedCount: (sc.affectedRequirements ?? []).length },
        dedupKey: buildDedupKey('scope_change', String(sc.id)),
        createdAt: sc.createdAt,
      });

      const decisionStatus: DecisionStatus =
        sc.approvalStatus === 'approved'
          ? 'approved'
          : sc.approvalStatus === 'rejected'
            ? 'rejected'
            : 'pending';

      queueDecision({
        title: `Scope Change Decision: ${sc.newFeatureTitle}`,
        description: sc.newFeatureDescription,
        decisionType: 'scope',
        status: decisionStatus,
        relatedRequirementId: null,
        sourceType: 'scope_change',
        sourceMeetingId: null,
        sourceRef: `Scope Change #${sc.id}`,
        sourceQuote: sc.requestText.slice(0, 500),
        decisionMaker: null,
        reason: sc.reviewNote,
        isAiSuggestion: sc.approvalStatus === 'awaiting_review',
        dedupKey: buildDedupKey('decision_scope_change', String(sc.id)),
        decidedAt: sc.approvalStatus === 'awaiting_review' ? null : sc.updatedAt,
        createdAt: sc.createdAt,
        updatedAt: sc.updatedAt,
      });

      queueEvent({
        eventType: 'scope_change_proposed',
        title: `Scope change proposed: ${sc.newFeatureTitle}`,
        description: sc.newFeatureDescription,
        actorLabel: 'Client Request / Groq Analyzer',
        sourceType: 'scope_change',
        relatedEntityKind: 'scope_change',
        relatedEntityId: sc.id,
        dedupKey: buildDedupKey('event', 'sc_proposed', String(sc.id)),
        occurredAt: sc.createdAt,
      });

      if (sc.approvalStatus !== 'awaiting_review') {
        queueEvent({
          eventType: 'scope_change_decided',
          title: `Scope change ${sc.approvalStatus}: ${sc.newFeatureTitle}`,
          description: sc.reviewNote || `Marked ${sc.approvalStatus} by user`,
          actorLabel: 'Authorized User',
          sourceType: 'scope_change',
          relatedEntityKind: 'scope_change',
          relatedEntityId: sc.id,
          dedupKey: buildDedupKey('event', 'sc_decided', String(sc.id), sc.approvalStatus),
          occurredAt: sc.updatedAt,
        });
      }

      for (const aff of sc.affectedRequirements ?? []) {
        queueLink({
          sourceKind: 'scope_change',
          sourceId: sc.id,
          sourceLabel: sc.newFeatureTitle,
          relationType: 'triggers_scope_change',
          targetKind: 'requirement',
          targetId: aff.requirementId,
          targetLabel: aff.title,
          isAiSuggestion: sc.approvalStatus === 'awaiting_review',
          approvalStatus:
            sc.approvalStatus === 'approved' ? 'approved' : 'ai_suggested',
        });
      }
    }

    // 8. Linked Meetings, Transcripts, Meeting Requirements, Gaps & Action Items
    const projMeetingsById = new Map(projMeetings.map((m) => [m.id, m]));
    const actionItemsById = new Map<number, typeof meetingActionItems.$inferSelect>();
    for (const act of projectRow.actionItems) {
      actionItemsById.set(act.id, act);
    }

    const actionUpdates: Array<{
      id: number;
      projectId: number;
      dueDateIso: string | null;
      needsDeadlineClarification: boolean;
    }> = [];

    for (const m of projMeetings) {
      const contentParts = [
        m.analysis?.meetingSummary ? `Summary: ${m.analysis.meetingSummary}` : null,
        m.transcript?.extractedText
          ? `Transcript excerpt: ${m.transcript.extractedText.slice(0, 4000)}`
          : null,
      ].filter(Boolean);

      queueItem({
        projectId,
        sourceType: 'meeting',
        sourceRecordId: m.id,
        title: `${m.title} (${m.meetingDate})`,
        content: contentParts.join('\n\n') || `Meeting recorded on ${m.meetingDate}`,
        sourceQuote: null,
        sourceAuthor: m.sourceType,
        sourceLocation: `${m.title} · ${m.meetingDate}`,
        approvalStatus: m.analysis ? 'approved' : 'awaiting_review',
        isAiSuggestion: false,
        confidenceScore: 95,
        metadataJson: {
          meetingId: m.id,
          meetingDate: m.meetingDate,
          status: m.status,
        },
        dedupKey: buildDedupKey('meeting', String(m.id)),
        createdAt: m.createdAt,
      });

      queueEvent({
        eventType: 'meeting_uploaded',
        title: `Meeting added: ${m.title}`,
        description: `Date: ${m.meetingDate} · Source: ${m.sourceType}`,
        actorLabel: 'Workspace User',
        sourceType: m.sourceType,
        relatedEntityKind: 'meeting',
        relatedEntityId: m.id,
        dedupKey: buildDedupKey('event', 'meeting_uploaded', String(m.id)),
        occurredAt: m.createdAt,
      });

      if (m.analysis) {
        queueEvent({
          eventType: 'meeting_analyzed',
          title: `Meeting analyzed: ${m.title}`,
          description: m.analysis.meetingSummary,
          actorLabel: 'BriefReady AI',
          sourceType: 'meeting_analysis',
          relatedEntityKind: 'meeting',
          relatedEntityId: m.id,
          dedupKey: buildDedupKey('event', 'meeting_analyzed', String(m.id)),
          occurredAt: m.analysis.analyzedAt,
        });
      }

      for (const mr of m.requirements) {
        queueItem({
          projectId,
          sourceType: 'transcript_segment',
          sourceRecordId: mr.id,
          title: `${mr.title} (from ${m.title})`,
          content: `[${mr.classification}] ${mr.description}${mr.conflictDetail ? ` · Conflict detail: ${mr.conflictDetail}` : ''}`,
          sourceQuote: mr.evidenceQuote,
          sourceAuthor: mr.speaker || 'Meeting Participant',
          sourceLocation: `${m.title} (${m.meetingDate})${mr.timestamp ? ` @ ${mr.timestamp}` : ''}`,
          approvalStatus:
            mr.classification === 'conflicting' ? 'awaiting_review' : 'ai_suggested',
          isAiSuggestion: true,
          confidenceScore:
            mr.confidence === 'high' ? 90 : mr.confidence === 'medium' ? 75 : 55,
          metadataJson: {
            meetingId: m.id,
            classification: mr.classification,
            speaker: mr.speaker,
            timestamp: mr.timestamp,
          },
          dedupKey: buildDedupKey('meeting_req', String(mr.id)),
          createdAt: mr.createdAt,
        });

        const matchedReq = reqByTitleLower.get(mr.title.trim().toLowerCase());
        queueLink({
          sourceKind: 'requirement',
          sourceId: matchedReq?.id ?? null,
          sourceLabel: matchedReq?.title ?? mr.title,
          relationType:
            mr.classification === 'conflicting' ? 'conflicts_with' : 'discussed_in',
          targetKind: 'meeting',
          targetId: m.id,
          targetLabel: `${m.title} (${m.meetingDate})`,
          isAiSuggestion: true,
          approvalStatus: 'ai_suggested',
        });
      }

      for (const gap of m.gaps) {
        if (
          gap.gapType === 'conflict_with_brief' ||
          gap.gapType === 'new_from_meeting' ||
          gap.gapType === 'decision_needed'
        ) {
          const decStatus: DecisionStatus =
            gap.status === 'applied'
              ? 'approved'
              : gap.status === 'dismissed'
                ? 'rejected'
                : 'pending';

          queueDecision({
            title: `${gap.gapType === 'conflict_with_brief' ? 'Meeting Conflict Review' : 'Meeting Proposal'}: ${gap.title}`,
            description: gap.description,
            decisionType:
              gap.gapType === 'conflict_with_brief'
                ? 'conflict_resolution'
                : 'scope',
            status: decStatus,
            relatedRequirementId: null,
            sourceType: 'meeting_gap',
            sourceMeetingId: m.id,
            sourceRef: `${m.title} (${m.meetingDate})`,
            sourceQuote: gap.meetingEvidence,
            decisionMaker: null,
            reason: gap.recommendedAction,
            isAiSuggestion: gap.status === 'open',
            dedupKey: buildDedupKey('decision_gap', String(gap.id)),
            decidedAt: gap.status === 'open' ? null : gap.createdAt,
            createdAt: gap.createdAt,
            updatedAt: gap.createdAt,
          });
        }
      }

      for (const action of m.actionItems) {
        const resolved = resolveActionItemDeadline(action.deadline, m.meetingDate);
        const nextDueIso = action.dueDateIso ?? resolved.dueDateIso;
        const nextNeedsClar =
          action.dueDateIso || resolved.dueDateIso
            ? false
            : resolved.needsDeadlineClarification;

        if (
          action.projectId !== projectId ||
          action.dueDateIso !== nextDueIso ||
          action.needsDeadlineClarification !== nextNeedsClar
        ) {
          actionUpdates.push({
            id: action.id,
            projectId,
            dueDateIso: nextDueIso,
            needsDeadlineClarification: nextNeedsClar,
          });
        }

        actionItemsById.set(action.id, {
          ...action,
          projectId,
          dueDateIso: nextDueIso,
          needsDeadlineClarification: nextNeedsClar,
        });
      }
    }

    // Batch-update meeting_action_items ONLY if any row actually changed
    for (const chunk of chunkArray(actionUpdates, KNOWLEDGE_BATCH_SIZE)) {
      const valueTuples = sql.join(
        chunk.map(
          (u) =>
            sql`(${u.id}::integer, ${u.projectId}::integer, ${u.dueDateIso}::text, ${u.needsDeadlineClarification}::boolean)`
        ),
        sql`, `
      );
      await tx.execute(sql`
        UPDATE meeting_action_items AS mai
        SET project_id = v.project_id,
            due_date_iso = v.due_date_iso,
            needs_deadline_clarification = v.needs_clar
        FROM (VALUES ${valueTuples}) AS v(id, project_id, due_date_iso, needs_clar)
        WHERE mai.id = v.id
      `);
    }

    // 9. Action Items -> Knowledge Items, Links & Events
    const allProjectActions = Array.from(actionItemsById.values());
    for (const act of allProjectActions) {
      const m = act.meetingId ? projMeetingsById.get(act.meetingId) : undefined;
      queueItem({
        projectId,
        sourceType: 'action_item',
        sourceRecordId: act.id,
        title: `Action Item: ${act.task}`,
        content: `Task: ${act.task}\nAssigned to: ${act.owner || 'Unassigned'}\nDeadline: ${act.deadline || 'Unspecified'}${act.dueDateIso ? ` (Resolved date: ${act.dueDateIso})` : ''}\nStatus: ${act.status} · Priority: ${act.priority}`,
        sourceQuote: act.evidenceQuote,
        sourceAuthor: act.owner || act.speaker || 'Unassigned',
        sourceLocation: m
          ? `${m.title} (${m.meetingDate})${act.timestamp ? ` @ ${act.timestamp}` : ''}`
          : 'Project Action Item',
        approvalStatus: act.status === 'completed' ? 'approved' : 'awaiting_review',
        isAiSuggestion: act.isAiSuggestion,
        confidenceScore: act.evidenceQuote ? 90 : 75,
        metadataJson: {
          owner: act.owner,
          deadline: act.deadline,
          dueDateIso: act.dueDateIso,
          status: act.status,
          priority: act.priority,
        },
        dedupKey: buildDedupKey('action_item', String(act.id)),
        createdAt: act.createdAt,
      });

      if (m) {
        queueLink({
          sourceKind: 'action_item',
          sourceId: act.id,
          sourceLabel: act.task,
          relationType: 'assigned_in',
          targetKind: 'meeting',
          targetId: m.id,
          targetLabel: `${m.title} (${m.meetingDate})`,
          isAiSuggestion: act.isAiSuggestion,
          approvalStatus: 'ai_suggested',
        });
      }

      queueEvent({
        eventType: 'action_item_created',
        title: `Action item: ${act.task}`,
        description: `Owner: ${act.owner || 'Unassigned'}${act.deadline ? ` · Deadline: ${act.deadline}` : ''}`,
        actorLabel: act.owner || 'BriefReady AI',
        sourceType: m ? 'meeting' : 'manual',
        relatedEntityKind: 'action_item',
        relatedEntityId: act.id,
        dedupKey: buildDedupKey('event', 'act_created', String(act.id)),
        occurredAt: act.createdAt,
      });

      if (act.status === 'completed') {
        queueEvent({
          eventType: 'action_item_completed',
          title: `Action item completed: ${act.task}`,
          description: act.owner ? `Completed by ${act.owner}` : null,
          actorLabel: act.owner || 'Workspace User',
          sourceType: 'action_item',
          relatedEntityKind: 'action_item',
          relatedEntityId: act.id,
          dedupKey: buildDedupKey('event', 'act_completed', String(act.id)),
          occurredAt: act.updatedAt,
        });
      }
    }

    // 10. Batch-insert strictly NEW Decisions, then index ALL Decisions into Items & Links
    const existingDecisionKeys = new Set(
      projectRow.decisions.map((d) => d.dedupKey)
    );
    const newDecisionsToInsert = Array.from(desiredDecisionsMap.values()).filter(
      (d) => !existingDecisionKeys.has(d.dedupKey)
    );

    const insertedDecisions: Array<typeof projectDecisions.$inferSelect> = [];
    for (const chunk of chunkArray(newDecisionsToInsert, KNOWLEDGE_BATCH_SIZE)) {
      const inserted = await tx
        .insert(projectDecisions)
        .values(chunk)
        .onConflictDoNothing({
          target: [projectDecisions.projectId, projectDecisions.dedupKey],
        })
        .returning();
      insertedDecisions.push(...inserted);
    }

    const allDecisions = [...projectRow.decisions, ...insertedDecisions];
    for (const dec of allDecisions) {
      queueItem({
        projectId,
        sourceType: 'decision',
        sourceRecordId: dec.id,
        title: `Decision (${dec.status}): ${dec.title}`,
        content: `${dec.description}${dec.reason ? `\nReason: ${dec.reason}` : ''}`,
        sourceQuote: dec.sourceQuote,
        sourceAuthor: dec.decisionMaker || 'Workspace User',
        sourceLocation: dec.sourceRef,
        approvalStatus: dec.status === 'approved' ? 'approved' : dec.status,
        isAiSuggestion: dec.isAiSuggestion,
        confidenceScore: dec.status === 'approved' ? 98 : 80,
        metadataJson: {
          decisionType: dec.decisionType,
          status: dec.status,
          version: dec.version,
        },
        dedupKey: buildDedupKey('decision_item', String(dec.id)),
        createdAt: dec.createdAt,
      });

      if (dec.relatedRequirementId) {
        const matched = projReqs.find((r) => r.id === dec.relatedRequirementId);
        if (matched) {
          queueLink({
            sourceKind: 'requirement',
            sourceId: matched.id,
            sourceLabel: matched.title,
            relationType: 'decided_by',
            targetKind: 'decision',
            targetId: dec.id,
            targetLabel: dec.title,
            isAiSuggestion: dec.isAiSuggestion,
            approvalStatus: dec.status === 'approved' ? 'approved' : 'ai_suggested',
          });
        }
      }
    }

    // 11. Batch-upsert ONLY new or changed Project Knowledge Items (100/chunk)
    const existingItemMap = new Map(
      projectRow.knowledgeItems.map((i) => [i.dedupKey, i])
    );
    const itemsToUpsert = Array.from(desiredItemsMap.values()).filter((cand) => {
      const existing = existingItemMap.get(cand.dedupKey);
      return !existing || knowledgeItemNeedsUpdate(existing, cand);
    });

    const upsertedItemsMap = new Map(existingItemMap);
    for (const chunk of chunkArray(itemsToUpsert, KNOWLEDGE_BATCH_SIZE)) {
      const savedChunk = await tx
        .insert(projectKnowledgeItems)
        .values(chunk)
        .onConflictDoUpdate({
          target: [projectKnowledgeItems.projectId, projectKnowledgeItems.dedupKey],
          set: {
            title: sql`excluded.title`,
            content: sql`excluded.content`,
            sourceQuote: sql`excluded.source_quote`,
            sourceAuthor: sql`excluded.source_author`,
            sourceLocation: sql`excluded.source_location`,
            approvalStatus: sql`excluded.approval_status`,
            isAiSuggestion: sql`excluded.is_ai_suggestion`,
            confidenceScore: sql`excluded.confidence_score`,
            metadataJson: sql`excluded.metadata_json`,
            updatedAt: sql`excluded.updated_at`,
          },
          setWhere: sql`(
            ${projectKnowledgeItems.title} IS DISTINCT FROM excluded.title OR
            ${projectKnowledgeItems.content} IS DISTINCT FROM excluded.content OR
            ${projectKnowledgeItems.sourceQuote} IS DISTINCT FROM excluded.source_quote OR
            ${projectKnowledgeItems.sourceAuthor} IS DISTINCT FROM excluded.source_author OR
            ${projectKnowledgeItems.sourceLocation} IS DISTINCT FROM excluded.source_location OR
            ${projectKnowledgeItems.approvalStatus} IS DISTINCT FROM excluded.approval_status OR
            ${projectKnowledgeItems.isAiSuggestion} IS DISTINCT FROM excluded.is_ai_suggestion OR
            ${projectKnowledgeItems.confidenceScore} IS DISTINCT FROM excluded.confidence_score
          )`,
        })
        .returning();

      for (const row of savedChunk) {
        upsertedItemsMap.set(row.dedupKey, row);
      }
    }

    // 12. Batch-insert strictly NEW Knowledge Links (100/chunk)
    const existingLinkKeys = new Set(
      projectRow.knowledgeLinks.map((l) => l.dedupKey)
    );
    const linksToInsert = Array.from(desiredLinksMap.values()).filter(
      (l) => !existingLinkKeys.has(l.dedupKey)
    );
    const insertedLinks: Array<typeof projectKnowledgeLinks.$inferSelect> = [];
    for (const chunk of chunkArray(linksToInsert, KNOWLEDGE_BATCH_SIZE)) {
      const savedLinks = await tx
        .insert(projectKnowledgeLinks)
        .values(chunk)
        .onConflictDoNothing({
          target: [projectKnowledgeLinks.projectId, projectKnowledgeLinks.dedupKey],
        })
        .returning();
      insertedLinks.push(...savedLinks);
    }

    // 13. Batch-insert strictly NEW Activity Events (100/chunk)
    const existingEventKeys = new Set(
      projectRow.activityEvents.map((e) => e.dedupKey)
    );
    const eventsToInsert = Array.from(desiredEventsMap.values()).filter(
      (e) => !existingEventKeys.has(e.dedupKey)
    );
    const insertedEvents: Array<typeof projectActivityEvents.$inferSelect> = [];
    for (const chunk of chunkArray(eventsToInsert, KNOWLEDGE_BATCH_SIZE)) {
      const savedEvents = await tx
        .insert(projectActivityEvents)
        .values(chunk)
        .onConflictDoNothing({
          target: [projectActivityEvents.projectId, projectActivityEvents.dedupKey],
        })
        .returning();
      insertedEvents.push(...savedEvents);
    }

    if (!options.returnBundle) {
      return true;
    }

    // Assemble bundle directly from synchronized in-memory collections (ZERO redundant re-queries)
    const allItems = Array.from(upsertedItemsMap.values()).sort((a, b) => {
      const timeDiff = b.updatedAt.getTime() - a.updatedAt.getTime();
      return timeDiff !== 0 ? timeDiff : b.id - a.id;
    });
    const allLinks = [...projectRow.knowledgeLinks, ...insertedLinks].sort(
      (a, b) => b.id - a.id
    );
    const sortedDecisions = [...allDecisions].sort((a, b) => {
      const timeDiff = b.updatedAt.getTime() - a.updatedAt.getTime();
      return timeDiff !== 0 ? timeDiff : b.id - a.id;
    });
    const sortedActions = [...allProjectActions].sort((a, b) => {
      const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
      return timeDiff !== 0 ? timeDiff : b.id - a.id;
    });
    const sortedEvents = [...projectRow.activityEvents, ...insertedEvents].sort(
      (a, b) => {
        const timeDiff = b.occurredAt.getTime() - a.occurredAt.getTime();
        return timeDiff !== 0 ? timeDiff : b.id - a.id;
      }
    );

    const reqTitleMap = new Map(projReqs.map((r) => [r.id, r.title]));
    const meetingMetaMap = new Map(
      projMeetings.map((m) => [m.id, { title: m.title, date: m.meetingDate }])
    );

    const serializedItems = allItems
      .filter(
        (i) => !options.filterSourceType || i.sourceType === options.filterSourceType
      )
      .map(serializeKnowledgeItem);
    const serializedDecisions = sortedDecisions.map((d) =>
      serializeDecision(d, reqTitleMap)
    );
    const serializedActions = sortedActions.map((a) =>
      serializeActionItem(a, meetingMetaMap, reqTitleMap)
    );
    const serializedEvents = sortedEvents.map(serializeActivityEvent);

    const approvedRequirements = projReqs.filter(
      (r) => r.status === 'approved' || r.approvalStatus === 'approved'
    ).length;
    const pendingDecisions = serializedDecisions.filter(
      (d) => d.status === 'pending'
    ).length;
    const unresolvedQuestions = projClars.filter((c) => !c.isResolved).length;
    const openActionItems = serializedActions.filter(
      (a) => a.status !== 'completed'
    ).length;

    const bundle: ProjectKnowledgeBundle = {
      project: {
        id: projectRow.id,
        title: projectRow.title,
        summary: projectRow.summary,
        originalRequest: projectRow.originalRequest,
        readinessStatus: projectRow.readinessStatus,
        clientName: projectRow.clientName ?? null,
        targetTimeline: projectRow.targetTimeline ?? null,
        budgetInfo: projectRow.budgetInfo ?? null,
        createdAt: projectRow.createdAt.toISOString(),
        updatedAt: projectRow.updatedAt.toISOString(),
      },
      overview: {
        totalKnowledgeItems: allItems.length,
        approvedRequirements,
        pendingDecisions,
        unresolvedQuestions,
        openActionItems,
        linkedMeetingsCount: projMeetings.length,
        scopeChangesCount: projScopes.length,
        timelineEventsCount: sortedEvents.length,
      },
      items: serializedItems,
      links: allLinks.map(serializeKnowledgeLink),
      decisions: serializedDecisions,
      actionItems: serializedActions,
      timeline: serializedEvents,
    };

    return bundle;
  });

  if (options.returnBundle) {
    return result as TReturnBundle extends true
      ? ProjectKnowledgeBundle | null
      : boolean;
  }
  return Boolean(result) as TReturnBundle extends true
    ? ProjectKnowledgeBundle | null
    : boolean;
}

/**
 * Idempotently connects all project data using batched PostgreSQL upserts
 * without overwriting human approvals.
 */
export async function syncProjectKnowledge(
  userId: number,
  projectId: number
): Promise<boolean> {
  return runBatchedProjectKnowledgeSync(userId, projectId, {
    returnBundle: false,
  });
}

export async function getProjectKnowledgeBundle(
  userId: number,
  projectId: number,
  filterSourceType?: KnowledgeSourceType
): Promise<ProjectKnowledgeBundle | null> {
  return runBatchedProjectKnowledgeSync(userId, projectId, {
    returnBundle: true,
    filterSourceType,
  });
}

export async function searchProjectKnowledge(
  userId: number,
  projectId: number,
  query: string,
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<ProjectKnowledgeSearchResult | null> {
  const bundle = await getProjectKnowledgeBundle(userId, projectId);
  if (!bundle) return null;

  const project = { id: bundle.project.id, title: bundle.project.title };
  const items = bundle.items;

  // Run PostgreSQL native FTS query strictly scoped by projectId
  let ftsIds: number[] = [];
  try {
    const ftsRows = await db
      .select({
        id: projectKnowledgeItems.id,
      })
      .from(projectKnowledgeItems)
      .where(
        and(
          eq(projectKnowledgeItems.projectId, projectId),
          sql`to_tsvector('english', coalesce(${projectKnowledgeItems.title}, '') || ' ' || coalesce(${projectKnowledgeItems.content}, '') || ' ' || coalesce(${projectKnowledgeItems.sourceQuote}, '')) @@ plainto_tsquery('english', ${query})`
        )
      )
      .orderBy(
        desc(
          sql`ts_rank(to_tsvector('english', coalesce(${projectKnowledgeItems.title}, '') || ' ' || coalesce(${projectKnowledgeItems.content}, '') || ' ' || coalesce(${projectKnowledgeItems.sourceQuote}, '')), plainto_tsquery('english', ${query}))`
        )
      )
      .limit(12);
    ftsIds = ftsRows.map((r) => r.id);
  } catch (err) {
    logger.warn('PostgreSQL FTS query fell back to in-memory hybrid ranker', {
      projectId,
      err: err instanceof Error ? err.message : 'unknown',
    });
  }

  return answerProjectKnowledgeQueryWithGroq(
    project.title,
    query,
    items,
    ftsIds,
    groqOverride
  );
}

export async function addKnowledgeDocumentRecord(
  userId: number,
  projectId: number,
  input: {
    sourceType: 'document' | 'client_request';
    title: string;
    content: string;
    sourceAuthor?: string;
    sourceLocation?: string;
    autoExtract: boolean;
  },
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<{
  item: ProjectKnowledgeItemRecord;
  extractedCounts: {
    requirements: number;
    decisions: number;
    actionItems: number;
    questions: number;
  };
} | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const existingReqs = await db
    .select({ title: requirements.title })
    .from(requirements)
    .where(eq(requirements.projectId, projectId));

  let extracted: Awaited<
    ReturnType<typeof extractKnowledgeFromDocumentWithGroq>
  > | null = null;
  if (input.autoExtract) {
    try {
      extracted = await extractKnowledgeFromDocumentWithGroq(
        {
          projectTitle: owned.title,
          existingRequirementTitles: existingReqs.map((r) => r.title),
          documentTitle: input.title,
          documentText: input.content,
        },
        groqOverride
      );
    } catch (err) {
      logger.warn('Auto knowledge extraction skipped/failed on document add', {
        projectId,
        err: err instanceof Error ? err.message : 'unknown',
      });
    }
  }

  const dedupKey = buildDedupKey(input.sourceType, input.title, input.content);
  const counts = { requirements: 0, decisions: 0, actionItems: 0, questions: 0 };

  const savedItem = await db.transaction(async (tx) => {
    const [insertedDoc] = await tx
      .insert(projectKnowledgeItems)
      .values({
        projectId,
        sourceType: input.sourceType,
        sourceRecordId: null,
        title: input.title,
        content: input.content,
        sourceQuote: input.content.slice(0, 500),
        sourceAuthor: input.sourceAuthor || 'User / Client',
        sourceLocation: input.sourceLocation || input.title,
        approvalStatus: 'awaiting_review',
        isAiSuggestion: false,
        confidenceScore: 95,
        metadataJson: { autoExtracted: Boolean(extracted) },
        dedupKey,
      })
      .onConflictDoUpdate({
        target: [projectKnowledgeItems.projectId, projectKnowledgeItems.dedupKey],
        set: {
          content: input.content,
          sourceAuthor: input.sourceAuthor || 'User / Client',
          updatedAt: new Date(),
        },
      })
      .returning();

    await insertActivityEventIgnoreDup(tx, {
      projectId,
      eventType: 'document_added',
      title: `Knowledge document added: ${input.title}`,
      description: input.content.slice(0, 200),
      actorLabel: input.sourceAuthor || 'Workspace User',
      sourceType: input.sourceType,
      relatedEntityKind: 'knowledge_item',
      relatedEntityId: insertedDoc.id,
      dedupKey: buildDedupKey('event', 'doc_added', String(insertedDoc.id)),
    });

    if (extracted) {
      for (const req of extracted.requirements) {
        const reqStatus = req.is_potential_scope_change ? 'proposed' : 'unclear';
        const rKey = buildDedupKey(reqStatus, req.title);
        const insertedReqs = await tx
          .insert(requirements)
          .values({
            projectId,
            status: reqStatus,
            title: req.title,
            description: req.description,
            sourceQuote: req.source_quote,
            category: req.category,
            sourceType: 'uploaded_document',
            sourceAuthor: input.sourceAuthor || null,
            sourceLocation: input.title,
            confidenceScore: 78,
            approvalStatus: 'ai_suggested',
            isAiSuggestion: true,
            version: 1,
            dedupKey: rKey,
          })
          .onConflictDoNothing({
            target: [requirements.projectId, requirements.dedupKey],
          })
          .returning();

        if (insertedReqs.length > 0) {
          counts.requirements += 1;
          await tx.insert(requirementVersions).values({
            requirementId: insertedReqs[0].id,
            projectId,
            versionNumber: 1,
            title: insertedReqs[0].title,
            description: insertedReqs[0].description,
            status: insertedReqs[0].status,
            category: insertedReqs[0].category,
            approvalStatus: insertedReqs[0].approvalStatus,
            sourceQuote: insertedReqs[0].sourceQuote,
            changedByUserId: userId,
            changedByLabel: 'Document Knowledge Extraction',
            changeReason: `Extracted from ${input.title}`,
            diffSummary: null,
          });
        }
      }

      for (const dec of extracted.decisions) {
        const insertedDecs = await tx
          .insert(projectDecisions)
          .values({
            projectId,
            title: dec.title,
            description: dec.description,
            decisionType: dec.decision_type,
            status: 'pending',
            sourceType: input.sourceType,
            sourceRef: input.title,
            sourceQuote: dec.source_quote,
            decisionMaker: dec.decision_maker,
            isAiSuggestion: true,
            dedupKey: buildDedupKey('decision', dec.title, input.title),
          })
          .onConflictDoNothing({
            target: [projectDecisions.projectId, projectDecisions.dedupKey],
          })
          .returning();
        if (insertedDecs.length > 0) counts.decisions += 1;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      for (const act of extracted.action_items) {
        const dl = resolveActionItemDeadline(act.deadline, todayIso);
        const insertedActs = await tx
          .insert(meetingActionItems)
          .values({
            meetingId: null,
            projectId,
            task: act.task,
            owner: act.owner,
            deadline: act.deadline,
            dueDateIso: dl.dueDateIso,
            needsDeadlineClarification: dl.needsDeadlineClarification,
            priority: act.priority,
            status: 'pending',
            evidenceQuote: act.evidence_quote,
            speaker: input.sourceAuthor || null,
            isAiSuggestion: true,
            dedupKey: buildDedupKey('doc_action', act.task, act.owner),
          })
          .onConflictDoNothing()
          .returning();
        if (insertedActs.length > 0) counts.actionItems += 1;
      }

      for (const q of extracted.questions) {
        await tx.insert(clarificationQuestions).values({
          projectId,
          question: q.question,
          relatedRequirement: q.related_requirement,
          whyItMatters: q.why_it_matters,
          priority: q.priority,
          priorityReason: `Extracted from ${input.title}`,
          isResolved: false,
        });
        counts.questions += 1;
      }
    }

    return insertedDoc;
  });

  await syncProjectKnowledge(userId, projectId);
  return { item: serializeKnowledgeItem(savedItem), extractedCounts: counts };
}

export async function createKnowledgeLinkRecord(
  userId: number,
  projectId: number,
  input: {
    sourceKind: string;
    sourceId?: number | null;
    sourceLabel: string;
    relationType: KnowledgeGraphRelationType;
    targetKind: string;
    targetId?: number | null;
    targetLabel: string;
  }
): Promise<ProjectKnowledgeLinkRecord | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const dedupKey = buildDedupKey(
    'link',
    input.sourceKind,
    String(input.sourceId ?? input.sourceLabel),
    input.relationType,
    input.targetKind,
    String(input.targetId ?? input.targetLabel)
  );

  const [saved] = await db
    .insert(projectKnowledgeLinks)
    .values({
      projectId,
      sourceKind: input.sourceKind,
      sourceId: input.sourceId ?? null,
      sourceLabel: input.sourceLabel,
      relationType: input.relationType,
      targetKind: input.targetKind,
      targetId: input.targetId ?? null,
      targetLabel: input.targetLabel,
      isAiSuggestion: false,
      approvalStatus: 'approved',
      dedupKey,
    })
    .onConflictDoUpdate({
      target: [projectKnowledgeLinks.projectId, projectKnowledgeLinks.dedupKey],
      set: { approvalStatus: 'approved', isAiSuggestion: false },
    })
    .returning();

  return serializeKnowledgeLink(saved);
}

export async function createDecisionRecord(
  userId: number,
  projectId: number,
  input: {
    title: string;
    description: string;
    decisionType: DecisionType;
    relatedRequirementId?: number | null;
    sourceType: string;
    sourceRef: string;
    sourceQuote?: string | null;
    decisionMaker?: string | null;
    reason?: string | null;
  }
): Promise<ProjectDecisionRecord | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const savedId = await db.transaction(async (tx) => {
    const dedupKey = buildDedupKey('manual_decision', input.title, input.sourceRef);
    const [inserted] = await tx
      .insert(projectDecisions)
      .values({
        projectId,
        title: input.title,
        description: input.description,
        decisionType: input.decisionType,
        status: 'pending',
        relatedRequirementId: input.relatedRequirementId ?? null,
        sourceType: input.sourceType,
        sourceRef: input.sourceRef,
        sourceQuote: input.sourceQuote ?? null,
        decisionMaker: input.decisionMaker ?? null,
        reason: input.reason ?? null,
        version: 1,
        isAiSuggestion: false,
        dedupKey,
      })
      .onConflictDoUpdate({
        target: [projectDecisions.projectId, projectDecisions.dedupKey],
        set: {
          description: input.description,
          updatedAt: new Date(),
        },
      })
      .returning();

    await tx.insert(projectDecisionHistory).values({
      decisionId: inserted.id,
      projectId,
      versionNumber: 1,
      title: inserted.title,
      description: inserted.description,
      status: inserted.status,
      reason: inserted.reason,
      changedByLabel: 'Workspace User',
    });

    await insertActivityEventIgnoreDup(tx, {
      projectId,
      eventType: 'decision_recorded',
      title: `Decision recorded: ${inserted.title}`,
      description: inserted.description,
      actorLabel: inserted.decisionMaker || 'Workspace User',
      sourceType: inserted.sourceType,
      relatedEntityKind: 'decision',
      relatedEntityId: inserted.id,
      dedupKey: buildDedupKey('event', 'dec_rec', String(inserted.id)),
    });

    return inserted.id;
  });

  await syncProjectKnowledge(userId, projectId);
  const rows = await db
    .select()
    .from(projectDecisions)
    .where(eq(projectDecisions.id, savedId));
  const reqRows = await db
    .select({ id: requirements.id, title: requirements.title })
    .from(requirements)
    .where(eq(requirements.projectId, projectId));
  return serializeDecision(rows[0], new Map(reqRows.map((r) => [r.id, r.title])));
}

export async function updateDecisionRecord(
  userId: number,
  projectId: number,
  decisionId: number,
  input: {
    action: 'approve' | 'reject' | 'supersede' | 'reset_pending' | 'edit';
    title?: string;
    description?: string;
    reason?: string;
    decisionMaker?: string;
    supersededByDecisionId?: number | null;
  }
): Promise<ProjectDecisionRecord | null> {
  const updatedRow = await db.transaction(async (tx) => {
    const owned = await tx.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!owned) return null;

    const existing = await tx.query.projectDecisions.findFirst({
      where: and(
        eq(projectDecisions.id, decisionId),
        eq(projectDecisions.projectId, projectId)
      ),
    });
    if (!existing) return null;

    // Backfill v1 history if decision was auto-synced without a history row yet
    const priorHistory = await tx
      .select({ id: projectDecisionHistory.id })
      .from(projectDecisionHistory)
      .where(eq(projectDecisionHistory.decisionId, decisionId))
      .limit(1);
    if (priorHistory.length === 0) {
      await tx.insert(projectDecisionHistory).values({
        decisionId,
        projectId,
        versionNumber: existing.version,
        title: existing.title,
        description: existing.description,
        status: existing.status,
        reason: existing.reason,
        changedByLabel: existing.decisionMaker || 'Initial Record',
        createdAt: existing.createdAt,
      });
    }

    let nextStatus = existing.status as DecisionStatus;
    if (input.action === 'approve') nextStatus = 'approved';
    else if (input.action === 'reject') nextStatus = 'rejected';
    else if (input.action === 'supersede') nextStatus = 'superseded';
    else if (input.action === 'reset_pending') nextStatus = 'pending';

    const nextVersion = existing.version + 1;
    const nextTitle = input.title ?? existing.title;
    const nextDesc = input.description ?? existing.description;
    const nextReason = input.reason ?? existing.reason;
    const nextMaker = input.decisionMaker ?? existing.decisionMaker;

    const [saved] = await tx
      .update(projectDecisions)
      .set({
        title: nextTitle,
        description: nextDesc,
        status: nextStatus,
        reason: nextReason,
        decisionMaker: nextMaker,
        supersededByDecisionId:
          input.supersededByDecisionId !== undefined
            ? input.supersededByDecisionId
            : existing.supersededByDecisionId,
        version: nextVersion,
        isAiSuggestion: nextStatus === 'pending' ? existing.isAiSuggestion : false,
        decidedAt: nextStatus === 'pending' ? null : new Date(),
        updatedAt: new Date(),
      })
      .where(eq(projectDecisions.id, decisionId))
      .returning();

    await tx.insert(projectDecisionHistory).values({
      decisionId,
      projectId,
      versionNumber: nextVersion,
      title: saved.title,
      description: saved.description,
      status: saved.status,
      reason: saved.reason,
      changedByLabel: saved.decisionMaker || 'Authorized User',
    });

    await insertActivityEventIgnoreDup(tx, {
      projectId,
      eventType: 'decision_updated',
      title: `Decision ${saved.status} (v${nextVersion}): ${saved.title}`,
      description: saved.reason || saved.description,
      actorLabel: saved.decisionMaker || 'Authorized User',
      sourceType: 'decision_history',
      relatedEntityKind: 'decision',
      relatedEntityId: saved.id,
      dedupKey: buildDedupKey(
        'event',
        'dec_upd',
        String(saved.id),
        String(nextVersion)
      ),
    });

    return saved;
  });

  if (!updatedRow) return null;
  await syncProjectKnowledge(userId, projectId);
  const reqRows = await db
    .select({ id: requirements.id, title: requirements.title })
    .from(requirements)
    .where(eq(requirements.projectId, projectId));
  return serializeDecision(updatedRow, new Map(reqRows.map((r) => [r.id, r.title])));
}

export async function getDecisionHistory(
  userId: number,
  projectId: number,
  decisionId: number
): Promise<ProjectDecisionHistoryRecord[] | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const rows = await db
    .select()
    .from(projectDecisionHistory)
    .where(
      and(
        eq(projectDecisionHistory.projectId, projectId),
        eq(projectDecisionHistory.decisionId, decisionId)
      )
    )
    .orderBy(desc(projectDecisionHistory.versionNumber));

  return rows.map(serializeDecisionHistory);
}

export async function createActionItemRecord(
  userId: number,
  projectId: number,
  input: {
    task: string;
    owner?: string | null;
    deadline?: string | null;
    dueDateIso?: string | null;
    requirementId?: number | null;
    meetingId?: number | null;
    priority: ActionItemPriority;
    evidenceQuote?: string | null;
  }
): Promise<ProjectActionItemRecord | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  let refDate: string | null = new Date().toISOString().slice(0, 10);
  if (input.meetingId) {
    const m = await db.query.meetings.findFirst({
      where: and(eq(meetings.id, input.meetingId), eq(meetings.userId, userId)),
    });
    if (m) refDate = m.meetingDate;
  }

  const dl = input.dueDateIso
    ? { dueDateIso: input.dueDateIso, needsDeadlineClarification: false }
    : resolveActionItemDeadline(input.deadline, refDate);

  const [inserted] = await db
    .insert(meetingActionItems)
    .values({
      meetingId: input.meetingId ?? null,
      projectId,
      requirementId: input.requirementId ?? null,
      task: input.task,
      owner: input.owner ?? null,
      deadline: input.deadline ?? null,
      dueDateIso: dl.dueDateIso,
      needsDeadlineClarification: dl.needsDeadlineClarification,
      priority: input.priority,
      status: 'pending',
      evidenceQuote: input.evidenceQuote ?? null,
      isAiSuggestion: false,
      dedupKey: buildDedupKey('manual_action', input.task, input.owner),
    })
    .returning();

  await syncProjectKnowledge(userId, projectId);
  const reqRows = await db
    .select({ id: requirements.id, title: requirements.title })
    .from(requirements)
    .where(eq(requirements.projectId, projectId));
  return serializeActionItem(
    inserted,
    new Map(),
    new Map(reqRows.map((r) => [r.id, r.title]))
  );
}

export async function updateActionItemRecord(
  userId: number,
  projectId: number,
  actionItemId: number,
  updates: {
    task?: string;
    owner?: string | null;
    deadline?: string | null;
    dueDateIso?: string | null;
    requirementId?: number | null;
    priority?: ActionItemPriority;
    status?: ActionItemStatus;
  }
): Promise<ProjectActionItemRecord | null> {
  const owned = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!owned) return null;

  const existing = await db.query.meetingActionItems.findFirst({
    where: and(
      eq(meetingActionItems.id, actionItemId),
      eq(meetingActionItems.projectId, projectId)
    ),
  });
  if (!existing) return null;

  let nextDueIso =
    updates.dueDateIso !== undefined ? updates.dueDateIso : existing.dueDateIso;
  let nextNeedsClar = existing.needsDeadlineClarification;

  if (updates.deadline !== undefined && updates.dueDateIso === undefined) {
    let refDate: string | null = existing.createdAt.toISOString().slice(0, 10);
    if (existing.meetingId) {
      const m = await db.query.meetings.findFirst({
        where: eq(meetings.id, existing.meetingId),
      });
      if (m) refDate = m.meetingDate;
    }
    const dl = resolveActionItemDeadline(updates.deadline, refDate);
    nextDueIso = dl.dueDateIso;
    nextNeedsClar = dl.needsDeadlineClarification;
  } else if (nextDueIso) {
    nextNeedsClar = false;
  }

  const [saved] = await db
    .update(meetingActionItems)
    .set({
      task: updates.task ?? existing.task,
      owner: updates.owner !== undefined ? updates.owner : existing.owner,
      deadline: updates.deadline !== undefined ? updates.deadline : existing.deadline,
      dueDateIso: nextDueIso,
      needsDeadlineClarification: nextNeedsClar,
      requirementId:
        updates.requirementId !== undefined
          ? updates.requirementId
          : existing.requirementId,
      priority: updates.priority ?? existing.priority,
      status: updates.status ?? existing.status,
      isAiSuggestion: false,
      updatedAt: new Date(),
    })
    .where(eq(meetingActionItems.id, actionItemId))
    .returning();

  await syncProjectKnowledge(userId, projectId);
  const reqRows = await db
    .select({ id: requirements.id, title: requirements.title })
    .from(requirements)
    .where(eq(requirements.projectId, projectId));
  return serializeActionItem(
    saved,
    new Map(),
    new Map(reqRows.map((r) => [r.id, r.title]))
  );
}

export async function updateProjectKnowledgeMeta(
  userId: number,
  projectId: number,
  updates: {
    clientName?: string | null;
    targetTimeline?: string | null;
    budgetInfo?: string | null;
  }
) {
  const existing = await db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
  });
  if (!existing) return null;

  const [saved] = await db
    .update(projects)
    .set({
      clientName:
        updates.clientName !== undefined ? updates.clientName : existing.clientName,
      targetTimeline:
        updates.targetTimeline !== undefined
          ? updates.targetTimeline
          : existing.targetTimeline,
      budgetInfo:
        updates.budgetInfo !== undefined ? updates.budgetInfo : existing.budgetInfo,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId))
    .returning();

  await syncProjectKnowledge(userId, projectId);
  return saved;
}

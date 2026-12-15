import { Router, type Response } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/security.ts';
import { ProjectIdParamSchema } from '../schemas/analysis.ts';
import {
  ConflictIdParamSchema,
  CriterionIdParamSchema,
  DependencyIdParamSchema,
  DuplicateIdParamSchema,
  GenerateAcceptanceCriteriaSchema,
  RequirementDecisionSchema,
  RequirementIdParamSchema,
  ResolveConflictSchema,
  ResolveDuplicateSchema,
  RunDeepIntelligenceSchema,
  ScopeChangeDecisionSchema,
  ScopeChangeIdParamSchema,
  ScopeChangeRequestSchema,
  UpdateAcceptanceCriterionSchema,
  UpdateDependencyApprovalSchema,
} from '../schemas/requirementIntelligence.ts';
import {
  getProjectDetail,
  getProjectRequirementById,
} from '../db/projectsRepo.ts';
import {
  applyRequirementDecisionRecord,
  computeProjectIntelligenceHash,
  decideScopeChangeReportRecord,
  findExistingScopeChangeReport,
  getProjectIntelligenceHash,
  getProjectIntelligenceSnapshot,
  getRequirementVersionHistory,
  listAcceptanceCriteriaForRequirement,
  listProjectMeetingTranscriptSnippets,
  resolveRequirementConflictRecord,
  resolveRequirementDuplicateRecord,
  saveAcceptanceCriteriaForRequirement,
  saveDeepIntelligenceResults,
  saveScopeChangeReportRecord,
  updateAcceptanceCriterionRecord,
  updateDependencyApprovalRecord,
} from '../db/intelligenceRepo.ts';
import {
  analyzeScopeChangeWithGroq,
  generateAcceptanceCriteriaWithGroq,
  runProjectIntelligenceWithGroq,
} from '../services/requirementIntelligenceService.ts';
import { GroqServiceError } from '../services/groqService.ts';

export const intelligenceRouter = Router();

const intelligenceAiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  keyPrefix: 'phase3-intelligence-ai',
  keyByUser: true,
  message:
    'Too many requirement intelligence AI requests. Please wait a few minutes and retry.',
});

intelligenceRouter.get(
  '/:projectId/intelligence',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    try {
      const snapshot = await getProjectIntelligenceSnapshot(
        req.dbUser!.id,
        idParsed.data
      );
      if (!snapshot) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ intelligence: snapshot });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load project requirement intelligence.';
      return res.status(500).json({ error: message });
    }
  }
);

intelligenceRouter.post(
  '/:projectId/intelligence/analyze',
  requireAuth,
  intelligenceAiLimiter,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = RunDeepIntelligenceSchema.safeParse(req.body ?? {});
    const force = bodyParsed.success ? bodyParsed.data.force : false;
    const userId = req.dbUser!.id;
    const projectId = idParsed.data;

    try {
      const project = await getProjectDetail(userId, projectId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found.' });
      }

      const meetingSnippets = await listProjectMeetingTranscriptSnippets(
        userId,
        projectId
      );
      const inputHash = computeProjectIntelligenceHash(project, meetingSnippets);
      const previousHash = await getProjectIntelligenceHash(userId, projectId);

      if (!force && previousHash && previousHash === inputHash) {
        const cached = await getProjectIntelligenceSnapshot(userId, projectId);
        return res.json({ intelligence: cached, cached: true });
      }

      const verified = await runProjectIntelligenceWithGroq(
        project,
        meetingSnippets
      );
      const snapshot = await saveDeepIntelligenceResults(
        userId,
        projectId,
        inputHash,
        verified
      );
      return res.json({ intelligence: snapshot, cached: false });
    } catch (error: unknown) {
      const status = error instanceof GroqServiceError ? error.statusCode : 500;
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to run requirement intelligence analysis.';
      return res.status(status).json({ error: message });
    }
  }
);

intelligenceRouter.post(
  '/:projectId/requirements/:requirementId/acceptance-criteria',
  requireAuth,
  intelligenceAiLimiter,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const reqIdParsed = RequirementIdParamSchema.safeParse(
      req.params.requirementId
    );
    if (!projectIdParsed.success || !reqIdParsed.success) {
      return res
        .status(400)
        .json({ error: 'Invalid project or requirement ID.' });
    }

    const bodyParsed = GenerateAcceptanceCriteriaSchema.safeParse(
      req.body ?? {}
    );
    const force = bodyParsed.success ? bodyParsed.data.force : false;
    const userId = req.dbUser!.id;

    try {
      const project = await getProjectDetail(userId, projectIdParsed.data);
      const requirement = await getProjectRequirementById(
        userId,
        projectIdParsed.data,
        reqIdParsed.data
      );
      if (!project || !requirement) {
        return res
          .status(404)
          .json({ error: 'Project or requirement not found.' });
      }

      const existing = await listAcceptanceCriteriaForRequirement(
        userId,
        projectIdParsed.data,
        reqIdParsed.data
      );
      if (!force && existing && existing.length > 0) {
        return res.json({ criteria: existing, cached: true });
      }

      const generated = await generateAcceptanceCriteriaWithGroq({
        projectTitle: project.title,
        requirementTitle: requirement.title,
        requirementDescription: requirement.description,
        category: requirement.category,
        sourceQuote: requirement.sourceQuote,
      });

      const saved = await saveAcceptanceCriteriaForRequirement(
        userId,
        projectIdParsed.data,
        reqIdParsed.data,
        generated
      );
      return res.status(201).json({ criteria: saved ?? [], cached: false });
    } catch (error: unknown) {
      const status = error instanceof GroqServiceError ? error.statusCode : 500;
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to generate acceptance criteria.';
      return res.status(status).json({ error: message });
    }
  }
);

intelligenceRouter.patch(
  '/:projectId/acceptance-criteria/:criterionId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const critIdParsed = CriterionIdParamSchema.safeParse(req.params.criterionId);
    if (!projectIdParsed.success || !critIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or criterion ID.' });
    }

    const bodyParsed = UpdateAcceptanceCriterionSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message ||
          'Invalid acceptance criterion update.',
      });
    }

    try {
      const updated = await updateAcceptanceCriterionRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        critIdParsed.data,
        bodyParsed.data
      );
      if (!updated) {
        return res
          .status(404)
          .json({ error: 'Project or acceptance criterion not found.' });
      }
      return res.json({ criterion: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to update acceptance criterion.';
      return res.status(500).json({ error: message });
    }
  }
);

intelligenceRouter.post(
  '/:projectId/requirements/:requirementId/decision',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const reqIdParsed = RequirementIdParamSchema.safeParse(
      req.params.requirementId
    );
    if (!projectIdParsed.success || !reqIdParsed.success) {
      return res
        .status(400)
        .json({ error: 'Invalid project or requirement ID.' });
    }

    const bodyParsed = RequirementDecisionSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid decision payload.',
      });
    }

    try {
      const result = await applyRequirementDecisionRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        reqIdParsed.data,
        bodyParsed.data.action,
        bodyParsed.data.reason
      );
      if (!result) {
        return res
          .status(404)
          .json({ error: 'Project or requirement not found.' });
      }
      return res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to apply requirement decision.';
      return res.status(500).json({ error: message });
    }
  }
);

intelligenceRouter.get(
  '/:projectId/requirements/:requirementId/history',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const reqIdParsed = RequirementIdParamSchema.safeParse(
      req.params.requirementId
    );
    if (!projectIdParsed.success || !reqIdParsed.success) {
      return res
        .status(400)
        .json({ error: 'Invalid project or requirement ID.' });
    }

    try {
      const versions = await getRequirementVersionHistory(
        req.dbUser!.id,
        projectIdParsed.data,
        reqIdParsed.data
      );
      if (!versions) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ versions });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load requirement history.';
      return res.status(500).json({ error: message });
    }
  }
);

intelligenceRouter.patch(
  '/:projectId/conflicts/:conflictId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const conflictIdParsed = ConflictIdParamSchema.safeParse(
      req.params.conflictId
    );
    if (!projectIdParsed.success || !conflictIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or conflict ID.' });
    }

    const bodyParsed = ResolveConflictSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid conflict resolution.',
      });
    }

    try {
      const conflict = await resolveRequirementConflictRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        conflictIdParsed.data,
        bodyParsed.data
      );
      if (!conflict) {
        return res
          .status(404)
          .json({ error: 'Project or conflict record not found.' });
      }
      return res.json({ conflict });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to resolve requirement conflict.';
      return res.status(500).json({ error: message });
    }
  }
);

intelligenceRouter.patch(
  '/:projectId/duplicates/:duplicateId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const dupIdParsed = DuplicateIdParamSchema.safeParse(req.params.duplicateId);
    if (!projectIdParsed.success || !dupIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or duplicate ID.' });
    }

    const bodyParsed = ResolveDuplicateSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid duplicate resolution.',
      });
    }

    try {
      const duplicate = await resolveRequirementDuplicateRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        dupIdParsed.data,
        bodyParsed.data
      );
      if (!duplicate) {
        return res
          .status(404)
          .json({ error: 'Project or duplicate suggestion not found.' });
      }
      return res.json({ duplicate });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to resolve duplicate requirement.';
      return res.status(500).json({ error: message });
    }
  }
);

intelligenceRouter.patch(
  '/:projectId/dependencies/:dependencyId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const depIdParsed = DependencyIdParamSchema.safeParse(
      req.params.dependencyId
    );
    if (!projectIdParsed.success || !depIdParsed.success) {
      return res
        .status(400)
        .json({ error: 'Invalid project or dependency ID.' });
    }

    const bodyParsed = UpdateDependencyApprovalSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid dependency approval.',
      });
    }

    try {
      const dependency = await updateDependencyApprovalRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        depIdParsed.data,
        bodyParsed.data.approvalStatus
      );
      if (!dependency) {
        return res
          .status(404)
          .json({ error: 'Project or dependency edge not found.' });
      }
      return res.json({ dependency });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to update dependency edge.';
      return res.status(500).json({ error: message });
    }
  }
);

intelligenceRouter.post(
  '/:projectId/scope-changes',
  requireAuth,
  intelligenceAiLimiter,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!projectIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = ScopeChangeRequestSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid scope change request.',
      });
    }

    const userId = req.dbUser!.id;
    const projectId = projectIdParsed.data;

    try {
      const project = await getProjectDetail(userId, projectId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found.' });
      }

      if (!bodyParsed.data.force) {
        const existing = await findExistingScopeChangeReport(
          userId,
          projectId,
          bodyParsed.data.requestText
        );
        if (existing) {
          return res.json({ report: existing, deduplicated: true });
        }
      }

      const verified = await analyzeScopeChangeWithGroq(
        project,
        bodyParsed.data.requestText
      );
      const report = await saveScopeChangeReportRecord(
        userId,
        projectId,
        bodyParsed.data.requestText,
        verified
      );
      return res.status(201).json({ report, deduplicated: false });
    } catch (error: unknown) {
      const status = error instanceof GroqServiceError ? error.statusCode : 500;
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to analyze scope change request.';
      return res.status(status).json({ error: message });
    }
  }
);

intelligenceRouter.patch(
  '/:projectId/scope-changes/:reportId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const reportIdParsed = ScopeChangeIdParamSchema.safeParse(req.params.reportId);
    if (!projectIdParsed.success || !reportIdParsed.success) {
      return res
        .status(400)
        .json({ error: 'Invalid project or scope change report ID.' });
    }

    const bodyParsed = ScopeChangeDecisionSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message ||
          'Invalid scope change decision.',
      });
    }

    try {
      const report = await decideScopeChangeReportRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        reportIdParsed.data,
        bodyParsed.data.decision,
        bodyParsed.data.reviewNote,
        bodyParsed.data.addApprovedRequirement
      );
      if (!report) {
        return res
          .status(404)
          .json({ error: 'Project or scope change report not found.' });
      }
      return res.json({ report });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to process scope change decision.';
      return res.status(500).json({ error: message });
    }
  }
);

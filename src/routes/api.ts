import { Router, type Response } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/security.ts';
import {
  AnalyzeRequestSchema,
  CreateProjectSchema,
  CreateRequirementSchema,
  ProjectIdParamSchema,
  RequirementFilterQuerySchema,
  UpdateBriefSchema,
  UpdateClarificationSchema,
  UpdateProjectSchema,
  UpdateRequirementSchema,
} from '../schemas/analysis.ts';
import {
  analyzeClientRequestWithGroq,
  GroqServiceError,
  isGroqConfigured,
} from '../services/groqService.ts';
import { verifyAndNormalizeAnalysis } from '../services/requirementService.ts';
import {
  createAnalyzedProject,
  createManualProject,
  createProjectRequirement,
  deleteProject,
  deleteProjectRequirement,
  DuplicateRecordError,
  findExistingProjectByRequest,
  getProjectBrief,
  getProjectDetail,
  getProjectRequirementById,
  listProjectGaps,
  listProjectRequirements,
  listUserProjects,
  saveProjectBrief,
  updateClarificationAndRequirement,
  updateProjectMeta,
  updateRequirementRecord,
} from '../db/projectsRepo.ts';
import { authRouter } from './auth.ts';
import { meetingsRouter } from './meetings.ts';
import { intelligenceRouter } from './intelligence.ts';
import { knowledgeRouter } from './knowledge.ts';

export const apiRouter = Router();

const aiAnalyzeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'ai-analyze',
  keyByUser: true,
  message: 'Too many requirement analysis requests. Please wait a few minutes and try again.',
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/meetings', meetingsRouter);
apiRouter.use('/projects', intelligenceRouter);
apiRouter.use('/projects', knowledgeRouter);

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    groqConfigured: isGroqConfigured(),
  });
});

function writeSseEvent(res: Response, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

apiRouter.post('/analyze', requireAuth, aiAnalyzeLimiter, async (req: AuthRequest, res: Response) => {
  const wantsStream = req.headers.accept?.includes('text/event-stream');
  const parsed = AnalyzeRequestSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid project request payload.',
    });
  }

  const dbUser = req.dbUser;
  if (!dbUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  if (wantsStream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
  }

  const emitStage = (stage: string, label: string) => {
    if (wantsStream) {
      writeSseEvent(res, { type: 'stage', stage, label });
    }
  };

  try {
    // Stage 1: Real validation & request preparation
    emitStage('reading', 'Reading project request');
    const { originalRequest, projectTitle } = parsed.data;

    // Idempotency check: return existing project if identical request was already analyzed for this user
    const existingProject = await findExistingProjectByRequest(
      dbUser.id,
      originalRequest
    );
    if (existingProject) {
      emitStage('preparing', 'Loading existing project analysis');
      if (wantsStream) {
        writeSseEvent(res, {
          type: 'complete',
          project: existingProject,
          deduplicated: true,
        });
        res.end();
        return;
      }
      return res.status(200).json({ project: existingProject, deduplicated: true });
    }

    // Stage 2: Real Groq LLM structured extraction
    emitStage('extracting', 'Extracting requirements');
    const rawAnalysis = await analyzeClientRequestWithGroq(originalRequest);

    // Stage 3: Real evidence quote matching & ambiguity verification
    emitStage('ambiguity', 'Checking ambiguity');
    const verified = verifyAndNormalizeAnalysis(
      originalRequest,
      rawAnalysis,
      projectTitle
    );

    // Stage 4: Real missing information & readiness classification
    emitStage('missing', 'Identifying missing information');
    // Readiness and missing fields are verified and structured above before persistence

    // Stage 5: Real brief generation & PostgreSQL transactional persistence
    emitStage('preparing', 'Preparing analysis');
    const savedProject = await createAnalyzedProject(
      dbUser.id,
      originalRequest,
      verified
    );

    if (wantsStream) {
      writeSseEvent(res, { type: 'complete', project: savedProject });
      res.end();
      return;
    }

    return res.status(201).json({ project: savedProject });
  } catch (error: unknown) {
    const statusCode =
      error instanceof GroqServiceError ? error.statusCode : 500;
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred while analyzing the request.';

    if (wantsStream) {
      writeSseEvent(res, { type: 'error', error: message, statusCode });
      res.end();
      return;
    }

    return res.status(statusCode).json({ error: message });
  }
});

apiRouter.post('/projects', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = CreateProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid project data.',
    });
  }

  try {
    const created = await createManualProject(req.dbUser!.id, parsed.data);
    return res.status(201).json({ project: created });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to create project.';
    return res.status(500).json({ error: message });
  }
});

apiRouter.get('/projects', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const items = await listUserProjects(req.dbUser!.id);
    return res.json({ projects: items });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to fetch projects.';
    return res.status(500).json({ error: message });
  }
});

apiRouter.get(
  '/projects/:projectId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    try {
      const project = await getProjectDetail(req.dbUser!.id, idParsed.data);
      if (!project) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ project });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load project.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.put(
  '/projects/:projectId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = UpdateProjectSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid project update.',
      });
    }

    try {
      const updated = await updateProjectMeta(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!updated) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ project: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to update project.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.delete(
  '/projects/:projectId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    try {
      const deleted = await deleteProject(req.dbUser!.id, idParsed.data);
      if (!deleted) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ deleted: true, id: idParsed.data });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to delete project.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.get(
  '/projects/:projectId/brief',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    try {
      const brief = await getProjectBrief(req.dbUser!.id, idParsed.data);
      if (!brief) {
        return res.status(404).json({ error: 'Project brief not found.' });
      }
      return res.json({ brief });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load project brief.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.put(
  '/projects/:projectId/brief',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = UpdateBriefSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid brief structure.',
      });
    }

    try {
      const saved = await saveProjectBrief(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!saved) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ brief: saved });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to save brief.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.post(
  '/projects/:projectId/clarifications',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = UpdateClarificationSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message ||
          'Invalid clarification update.',
      });
    }

    try {
      const updatedProject = await updateClarificationAndRequirement(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!updatedProject) {
        return res
          .status(404)
          .json({ error: 'Project or clarification question not found.' });
      }
      return res.json({ project: updatedProject });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to update clarification.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.get(
  '/projects/:projectId/requirements',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!projectIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }
    const queryParsed = RequirementFilterQuerySchema.safeParse(req.query);
    if (!queryParsed.success) {
      return res.status(400).json({ error: 'Invalid status filter.' });
    }

    try {
      const items = await listProjectRequirements(
        req.dbUser!.id,
        projectIdParsed.data,
        queryParsed.data.status
      );
      if (!items) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ requirements: items });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load requirements.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.post(
  '/projects/:projectId/requirements',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!projectIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = CreateRequirementSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid requirement payload.',
      });
    }

    try {
      const created = await createProjectRequirement(
        req.dbUser!.id,
        projectIdParsed.data,
        bodyParsed.data
      );
      if (!created) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.status(201).json(created);
    } catch (error: unknown) {
      if (error instanceof DuplicateRecordError) {
        return res.status(409).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Unable to create requirement.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.get(
  '/projects/:projectId/requirements/:requirementId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const reqIdParsed = ProjectIdParamSchema.safeParse(req.params.requirementId);
    if (!projectIdParsed.success || !reqIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or requirement ID.' });
    }

    try {
      const requirement = await getProjectRequirementById(
        req.dbUser!.id,
        projectIdParsed.data,
        reqIdParsed.data
      );
      if (!requirement) {
        return res
          .status(404)
          .json({ error: 'Project or requirement not found.' });
      }
      return res.json({ requirement });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load requirement.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.patch(
  '/projects/:projectId/requirements/:requirementId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const reqIdParsed = ProjectIdParamSchema.safeParse(req.params.requirementId);
    if (!projectIdParsed.success || !reqIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or requirement ID.' });
    }

    const bodyParsed = UpdateRequirementSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid requirement update.',
      });
    }

    try {
      const updatedProject = await updateRequirementRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        reqIdParsed.data,
        bodyParsed.data
      );
      if (!updatedProject) {
        return res
          .status(404)
          .json({ error: 'Project or requirement not found.' });
      }
      return res.json({ project: updatedProject });
    } catch (error: unknown) {
      if (error instanceof DuplicateRecordError) {
        return res.status(409).json({ error: error.message });
      }
      const message =
        error instanceof Error ? error.message : 'Unable to update requirement.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.delete(
  '/projects/:projectId/requirements/:requirementId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const reqIdParsed = ProjectIdParamSchema.safeParse(req.params.requirementId);
    if (!projectIdParsed.success || !reqIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or requirement ID.' });
    }

    try {
      const updatedProject = await deleteProjectRequirement(
        req.dbUser!.id,
        projectIdParsed.data,
        reqIdParsed.data
      );
      if (!updatedProject) {
        return res
          .status(404)
          .json({ error: 'Project or requirement not found.' });
      }
      return res.json({ project: updatedProject });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to delete requirement.';
      return res.status(500).json({ error: message });
    }
  }
);

apiRouter.get(
  '/projects/:projectId/gaps',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!projectIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    try {
      const gaps = await listProjectGaps(req.dbUser!.id, projectIdParsed.data);
      if (!gaps) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ gaps });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load project gaps.';
      return res.status(500).json({ error: message });
    }
  }
);

import { Router, type Response } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/security.ts';
import { ProjectIdParamSchema } from '../schemas/analysis.ts';
import {
  ActionItemIdParamSchema,
  AddKnowledgeDocumentSchema,
  CreateActionItemSchema,
  CreateDecisionSchema,
  CreateKnowledgeLinkSchema,
  DecisionIdParamSchema,
  KnowledgeQueryFilterSchema,
  KnowledgeSearchRequestSchema,
  UpdateActionItemSchema,
  UpdateDecisionSchema,
  UpdateProjectKnowledgeMetaSchema,
} from '../schemas/knowledge.ts';
import {
  addKnowledgeDocumentRecord,
  createActionItemRecord,
  createDecisionRecord,
  createKnowledgeLinkRecord,
  getDecisionHistory,
  getProjectKnowledgeBundle,
  searchProjectKnowledge,
  updateActionItemRecord,
  updateDecisionRecord,
  updateProjectKnowledgeMeta,
} from '../db/knowledgeRepo.ts';
import { GroqServiceError } from '../services/groqService.ts';

export const knowledgeRouter = Router();

const knowledgeAiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 45,
  keyPrefix: 'phase4-knowledge-ai',
  keyByUser: true,
  message:
    'Too many Project Knowledge AI requests. Please wait a few minutes and try again.',
});

knowledgeRouter.get(
  '/:projectId/knowledge',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const filterParsed = KnowledgeQueryFilterSchema.safeParse(req.query);
    if (!filterParsed.success) {
      return res.status(400).json({ error: 'Invalid knowledge filter parameter.' });
    }

    try {
      const bundle = await getProjectKnowledgeBundle(
        req.dbUser!.id,
        idParsed.data,
        filterParsed.data.sourceType
      );
      if (!bundle) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ knowledge: bundle });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load project knowledge repository.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.post(
  '/:projectId/knowledge/sync',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    try {
      const bundle = await getProjectKnowledgeBundle(req.dbUser!.id, idParsed.data);
      if (!bundle) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ knowledge: bundle });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to synchronize project knowledge.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.patch(
  '/:projectId/knowledge/meta',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = UpdateProjectKnowledgeMetaSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid project metadata.',
      });
    }

    try {
      const updated = await updateProjectKnowledgeMeta(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!updated) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const bundle = await getProjectKnowledgeBundle(req.dbUser!.id, idParsed.data);
      return res.json({ knowledge: bundle });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to update project metadata.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.post(
  '/:projectId/knowledge/items',
  requireAuth,
  knowledgeAiLimiter,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = AddKnowledgeDocumentSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid knowledge item.',
      });
    }

    try {
      const result = await addKnowledgeDocumentRecord(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!result) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.status(201).json(result);
    } catch (error: unknown) {
      const status = error instanceof GroqServiceError ? error.statusCode : 500;
      const message =
        error instanceof Error ? error.message : 'Unable to add knowledge item.';
      return res.status(status).json({ error: message });
    }
  }
);

knowledgeRouter.post(
  '/:projectId/knowledge/search',
  requireAuth,
  knowledgeAiLimiter,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = KnowledgeSearchRequestSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid search query.',
      });
    }

    try {
      const result = await searchProjectKnowledge(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data.query
      );
      if (!result) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.json({ result });
    } catch (error: unknown) {
      const status = error instanceof GroqServiceError ? error.statusCode : 500;
      const message =
        error instanceof Error ? error.message : 'Unable to search project knowledge.';
      return res.status(status).json({ error: message });
    }
  }
);

knowledgeRouter.post(
  '/:projectId/knowledge/links',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = CreateKnowledgeLinkSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid knowledge link.',
      });
    }

    try {
      const link = await createKnowledgeLinkRecord(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!link) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.status(201).json({ link });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to link knowledge records.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.post(
  '/:projectId/decisions',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = CreateDecisionSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid decision payload.',
      });
    }

    try {
      const decision = await createDecisionRecord(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!decision) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.status(201).json({ decision });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to create decision.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.patch(
  '/:projectId/decisions/:decisionId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const decisionIdParsed = DecisionIdParamSchema.safeParse(req.params.decisionId);
    if (!projectIdParsed.success || !decisionIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or decision ID.' });
    }

    const bodyParsed = UpdateDecisionSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid decision update.',
      });
    }

    try {
      const decision = await updateDecisionRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        decisionIdParsed.data,
        bodyParsed.data
      );
      if (!decision) {
        return res.status(404).json({ error: 'Project or decision not found.' });
      }
      return res.json({ decision });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to update decision.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.get(
  '/:projectId/decisions/:decisionId/history',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const decisionIdParsed = DecisionIdParamSchema.safeParse(req.params.decisionId);
    if (!projectIdParsed.success || !decisionIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or decision ID.' });
    }

    try {
      const history = await getDecisionHistory(
        req.dbUser!.id,
        projectIdParsed.data,
        decisionIdParsed.data
      );
      if (!history) {
        return res.status(404).json({ error: 'Project or decision not found.' });
      }
      return res.json({ history });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load decision history.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.post(
  '/:projectId/action-items',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const bodyParsed = CreateActionItemSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid action item.',
      });
    }

    try {
      const actionItem = await createActionItemRecord(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      if (!actionItem) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      return res.status(201).json({ actionItem });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to create action item.';
      return res.status(500).json({ error: message });
    }
  }
);

knowledgeRouter.patch(
  '/:projectId/action-items/:actionItemId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const projectIdParsed = ProjectIdParamSchema.safeParse(req.params.projectId);
    const actionIdParsed = ActionItemIdParamSchema.safeParse(
      req.params.actionItemId
    );
    if (!projectIdParsed.success || !actionIdParsed.success) {
      return res.status(400).json({ error: 'Invalid project or action item ID.' });
    }

    const bodyParsed = UpdateActionItemSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: bodyParsed.error.issues[0]?.message || 'Invalid action item update.',
      });
    }

    try {
      const actionItem = await updateActionItemRecord(
        req.dbUser!.id,
        projectIdParsed.data,
        actionIdParsed.data,
        bodyParsed.data
      );
      if (!actionItem) {
        return res.status(404).json({ error: 'Project or action item not found.' });
      }
      return res.json({ actionItem });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to update action item.';
      return res.status(500).json({ error: message });
    }
  }
);

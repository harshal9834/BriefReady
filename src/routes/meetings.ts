import { Router, type Response } from 'express';
import multer from 'multer';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  ApplyMeetingUpdatesSchema,
  MeetingIdParamSchema,
  MeetingIngestSchema,
  MeetingUploadMetadataSchema,
  QuestionIdParamSchema,
  UpdateMeetingQuestionSchema,
} from '../schemas/meetings.ts';
import {
  MAX_STORED_TRANSCRIPT_CHARS,
  MAX_TRANSCRIPT_FILE_BYTES,
  MIN_TRANSCRIPT_CHARS,
  normalizeTranscriptText,
  parseTranscriptBuffer,
  TranscriptParseError,
} from '../services/transcriptParser.ts';
import { analyzeMeetingTranscriptWithGroq } from '../services/meetingAnalysisService.ts';
import { GroqServiceError } from '../services/groqService.ts';
import { MEETING_SOURCE_PROVIDERS } from '../services/meetingProviders.ts';
import { getProjectDetail } from '../db/projectsRepo.ts';
import {
  applyApprovedMeetingUpdatesToProject,
  createMeetingWithTranscript,
  deleteMeetingQuestion,
  deleteMeetingRecord,
  getMeetingDetail,
  listUserMeetings,
  saveMeetingAnalysisResult,
  setMeetingStatus,
  updateMeetingQuestion,
} from '../db/meetingsRepo.ts';

export const meetingsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_TRANSCRIPT_FILE_BYTES,
    files: 1,
  },
});

function writeSseEvent(res: Response, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

meetingsRouter.get('/providers', requireAuth, (_req, res) => {
  return res.json({ providers: MEETING_SOURCE_PROVIDERS });
});

meetingsRouter.post(
  '/upload',
  requireAuth,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: 'Transcript file exceeds the 5 MB limit. Please upload a smaller file.',
          });
        }
        return res.status(400).json({
          error: 'Unable to process uploaded file. Verify it is a valid TXT, DOCX, or PDF file.',
        });
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    const file = req.file;
    if (!file) {
      return res.status(400).json({
        error: 'Please attach a meeting transcript file in TXT, DOCX, or PDF format.',
      });
    }

    const metaParsed = MeetingUploadMetadataSchema.safeParse(req.body);
    if (!metaParsed.success) {
      return res.status(400).json({
        error:
          metaParsed.error.issues[0]?.message || 'Invalid meeting metadata.',
      });
    }

    const rawSource =
      typeof req.body?.sourceType === 'string' ? req.body.sourceType : '';
    const sourceType =
      rawSource === 'google_meet' ||
      rawSource === 'zoom' ||
      rawSource === 'microsoft_teams' ||
      rawSource === 'chrome_extension'
        ? rawSource
        : 'transcript_upload';

    try {
      const parsedTranscript = await parseTranscriptBuffer(
        file.originalname,
        file.buffer
      );

      const created = await createMeetingWithTranscript(req.dbUser!.id, {
        projectId: metaParsed.data.projectId,
        projectName: metaParsed.data.projectName,
        title: metaParsed.data.meetingTitle,
        meetingDate: metaParsed.data.meetingDate,
        sourceType,
        consentConfirmed: metaParsed.data.consentConfirmed,
        originalFilename: file.originalname.slice(0, 200),
        fileType: parsedTranscript.fileType,
        fileSizeBytes: file.size,
        extractedText: parsedTranscript.extractedText,
        wordCount: parsedTranscript.wordCount,
      });

      return res.status(201).json({
        meeting: created,
        truncated: parsedTranscript.truncated,
      });
    } catch (error: unknown) {
      if (error instanceof TranscriptParseError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to upload meeting transcript.';
      return res.status(500).json({ error: message });
    }
  }
);

/**
 * Unified JSON transcript ingestion endpoint used by:
 * 1) Official Google Meet / Google Drive sync (plain-text & exported Google Docs)
 * 2) BriefReady Chrome Extension (Manifest V3) consented caption & meeting note capture
 */
meetingsRouter.post(
  '/ingest',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const parsed = MeetingIngestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error:
          parsed.error.issues[0]?.message ||
          'Invalid meeting transcript payload.',
      });
    }

    const cleaned = normalizeTranscriptText(parsed.data.transcriptText);
    if (cleaned.length < MIN_TRANSCRIPT_CHARS) {
      return res.status(400).json({
        error:
          'Normalized transcript is too short (fewer than 30 characters). Capture or provide a fuller conversation before analyzing.',
      });
    }

    const truncated = cleaned.length > MAX_STORED_TRANSCRIPT_CHARS;
    const finalText = truncated
      ? cleaned.slice(0, MAX_STORED_TRANSCRIPT_CHARS)
      : cleaned;
    const wordCount = finalText
      .split(/\s+/)
      .filter((token) => token.length > 0).length;
    const byteSize = Buffer.byteLength(finalText, 'utf8');

    const defaultFilename =
      parsed.data.sourceType === 'google_meet'
        ? `${parsed.data.meetingTitle.slice(0, 80)} (Google Meet).txt`
        : parsed.data.sourceType === 'chrome_extension'
          ? `${parsed.data.meetingTitle.slice(0, 80)} (Chrome Extension).txt`
          : `${parsed.data.meetingTitle.slice(0, 80)}.txt`;

    const resolvedFileType =
      parsed.data.fileType ??
      (parsed.data.sourceType === 'google_meet'
        ? 'google_doc'
        : parsed.data.sourceType === 'chrome_extension'
          ? 'live_capture'
          : 'txt');

    const userId = req.dbUser!.id;

    try {
      const created = await createMeetingWithTranscript(userId, {
        projectId: parsed.data.projectId,
        projectName: parsed.data.projectName,
        title: parsed.data.meetingTitle,
        meetingDate: parsed.data.meetingDate,
        sourceType: parsed.data.sourceType,
        consentConfirmed: parsed.data.consentConfirmed,
        originalFilename: (parsed.data.originalFilename || defaultFilename).slice(
          0,
          200
        ),
        fileType: resolvedFileType,
        fileSizeBytes: byteSize,
        extractedText: finalText,
        wordCount,
      });

      if (!parsed.data.autoAnalyze) {
        return res.status(201).json({
          meeting: created,
          truncated,
          analyzed: false,
        });
      }

      // Optional synchronous analysis for Chrome Extension one-click workflow;
      // preserves the saved transcript even if Groq is unconfigured or transiently fails.
      try {
        await setMeetingStatus(userId, created.id, 'analyzing');
        const linkedProject = created.projectId
          ? await getProjectDetail(userId, created.projectId)
          : null;
        const verified = await analyzeMeetingTranscriptWithGroq(
          finalText,
          {
            projectName: created.projectName,
            meetingTitle: created.title,
            meetingDate: created.meetingDate,
          },
          linkedProject
        );
        const analyzedMeeting = await saveMeetingAnalysisResult(
          userId,
          created.id,
          verified
        );
        return res.status(201).json({
          meeting: analyzedMeeting,
          truncated,
          analyzed: true,
        });
      } catch (analysisErr: unknown) {
        await setMeetingStatus(userId, created.id, 'failed');
        const analysisError =
          analysisErr instanceof Error
            ? analysisErr.message
            : 'Saved transcript, but AI analysis could not run right now.';
        const refreshed = (await getMeetingDetail(userId, created.id)) ?? created;
        return res.status(201).json({
          meeting: refreshed,
          truncated,
          analyzed: false,
          analysisError,
        });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to ingest meeting transcript.';
      const status = message.includes('Selected BriefReady project') ? 404 : 500;
      return res.status(status).json({ error: message });
    }
  }
);

meetingsRouter.post(
  '/:meetingId/analyze',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const wantsStream = req.headers.accept?.includes('text/event-stream');
    const userId = req.dbUser!.id;
    const meetingId = idParsed.data;

    let meeting;
    try {
      meeting = await getMeetingDetail(userId, meetingId);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load meeting.';
      return res.status(500).json({ error: message });
    }

    if (!meeting || !meeting.transcript) {
      return res
        .status(404)
        .json({ error: 'Meeting or transcript not found.' });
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
      emitStage('loading_transcript', 'Loading transcript and project brief');
      await setMeetingStatus(userId, meetingId, 'analyzing');

      const linkedProject = meeting.projectId
        ? await getProjectDetail(userId, meeting.projectId)
        : null;

      emitStage('analyzing_meeting', 'Analyzing meeting conversation with Groq');
      const verifiedAnalysis = await analyzeMeetingTranscriptWithGroq(
        meeting.transcript.extractedText,
        {
          projectName: meeting.projectName,
          meetingTitle: meeting.title,
          meetingDate: meeting.meetingDate,
        },
        linkedProject
      );

      emitStage('verifying_evidence', 'Verifying transcript quotations');
      emitStage('detecting_gaps', 'Comparing against existing project brief');
      emitStage('saving_report', 'Saving meeting intelligence report');

      const savedMeeting = await saveMeetingAnalysisResult(
        userId,
        meetingId,
        verifiedAnalysis
      );

      if (wantsStream) {
        writeSseEvent(res, { type: 'complete', meeting: savedMeeting });
        res.end();
        return;
      }

      return res.json({ meeting: savedMeeting });
    } catch (error: unknown) {
      await setMeetingStatus(userId, meetingId, 'failed');
      const statusCode =
        error instanceof GroqServiceError ? error.statusCode : 500;
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to analyze this meeting transcript.';

      if (wantsStream) {
        writeSseEvent(res, { type: 'error', error: message, statusCode });
        res.end();
        return;
      }

      return res.status(statusCode).json({ error: message });
    }
  }
);

meetingsRouter.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  const rawProjectId = req.query.projectId;
  let projectIdFilter: number | undefined;
  if (rawProjectId !== undefined && rawProjectId !== '') {
    const parsed = MeetingIdParamSchema.safeParse(rawProjectId);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid projectId query parameter.' });
    }
    projectIdFilter = parsed.data;
  }

  try {
    const items = await listUserMeetings(req.dbUser!.id, projectIdFilter);
    return res.json({ meetings: items });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to fetch meetings.';
    return res.status(500).json({ error: message });
  }
});

meetingsRouter.get(
  '/:meetingId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    try {
      const meeting = await getMeetingDetail(req.dbUser!.id, idParsed.data);
      if (!meeting) {
        return res.status(404).json({ error: 'Meeting not found.' });
      }
      return res.json({ meeting });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load meeting.';
      return res.status(500).json({ error: message });
    }
  }
);

meetingsRouter.delete(
  '/:meetingId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    try {
      const deleted = await deleteMeetingRecord(req.dbUser!.id, idParsed.data);
      if (!deleted) {
        return res.status(404).json({ error: 'Meeting not found.' });
      }
      return res.json({ deleted: true, id: idParsed.data });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to delete meeting.';
      return res.status(500).json({ error: message });
    }
  }
);

meetingsRouter.get(
  '/:meetingId/analysis',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    try {
      const meeting = await getMeetingDetail(req.dbUser!.id, idParsed.data);
      if (!meeting) {
        return res.status(404).json({ error: 'Meeting not found.' });
      }
      return res.json({
        analysis: meeting.analysis,
        requirements: meeting.requirements,
        actionItems: meeting.actionItems,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to fetch meeting analysis.';
      return res.status(500).json({ error: message });
    }
  }
);

meetingsRouter.get(
  '/:meetingId/gaps',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    try {
      const meeting = await getMeetingDetail(req.dbUser!.id, idParsed.data);
      if (!meeting) {
        return res.status(404).json({ error: 'Meeting not found.' });
      }
      return res.json({
        projectId: meeting.projectId,
        gaps: meeting.gaps,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to fetch requirement gaps.';
      return res.status(500).json({ error: message });
    }
  }
);

meetingsRouter.get(
  '/:meetingId/questions',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    try {
      const meeting = await getMeetingDetail(req.dbUser!.id, idParsed.data);
      if (!meeting) {
        return res.status(404).json({ error: 'Meeting not found.' });
      }
      return res.json({ questions: meeting.questions });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to fetch meeting clarification questions.';
      return res.status(500).json({ error: message });
    }
  }
);

meetingsRouter.put(
  '/:meetingId/questions/:questionId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const meetingIdParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    const questionIdParsed = QuestionIdParamSchema.safeParse(
      req.params.questionId
    );
    if (!meetingIdParsed.success || !questionIdParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting or question ID.' });
    }

    const bodyParsed = UpdateMeetingQuestionSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message || 'Invalid question update.',
      });
    }

    try {
      const updated = await updateMeetingQuestion(
        req.dbUser!.id,
        meetingIdParsed.data,
        questionIdParsed.data,
        bodyParsed.data
      );
      if (!updated) {
        return res
          .status(404)
          .json({ error: 'Meeting or clarification question not found.' });
      }
      return res.json({ meeting: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to update question.';
      return res.status(500).json({ error: message });
    }
  }
);

meetingsRouter.delete(
  '/:meetingId/questions/:questionId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const meetingIdParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    const questionIdParsed = QuestionIdParamSchema.safeParse(
      req.params.questionId
    );
    if (!meetingIdParsed.success || !questionIdParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting or question ID.' });
    }

    try {
      const updated = await deleteMeetingQuestion(
        req.dbUser!.id,
        meetingIdParsed.data,
        questionIdParsed.data
      );
      if (!updated) {
        return res
          .status(404)
          .json({ error: 'Meeting or clarification question not found.' });
      }
      return res.json({ meeting: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to delete question.';
      return res.status(500).json({ error: message });
    }
  }
);

meetingsRouter.post(
  '/:meetingId/apply-updates',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const idParsed = MeetingIdParamSchema.safeParse(req.params.meetingId);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const bodyParsed = ApplyMeetingUpdatesSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error:
          bodyParsed.error.issues[0]?.message ||
          'Invalid brief update selection.',
      });
    }

    try {
      const result = await applyApprovedMeetingUpdatesToProject(
        req.dbUser!.id,
        idParsed.data,
        bodyParsed.data
      );
      return res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to apply approved updates to the project brief.';
      const status =
        message.includes('not found')
          ? 404
          : message.includes('Select at least one')
            ? 400
            : 500;
      return res.status(status).json({ error: message });
    }
  }
);

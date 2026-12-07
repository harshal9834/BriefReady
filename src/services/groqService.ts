import Groq from 'groq-sdk';
import {
  GroqAnalysisResponseSchema,
  type GroqAnalysisResponse,
} from '../schemas/analysis.ts';
import {
  REQUIREMENT_ANALYSIS_SYSTEM_PROMPT,
  buildRequirementAnalysisUserPrompt,
} from '../prompts/requirementAnalysis.ts';

export class GroqServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = 'GROQ_ERROR') {
    super(message);
    this.name = 'GroqServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
const REQUEST_TIMEOUT_MS = 35000;

function getGroqClient(): { client: Groq; model: string } {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || apiKey === 'YOUR_GROQ_API_KEY') {
    throw new GroqServiceError(
      'Groq API key is not configured. Add GROQ_API_KEY in AI Studio Settings → Secrets to run live AI requirement analysis.',
      503,
      'GROQ_API_KEY_MISSING'
    );
  }

  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  const client = new Groq({
    apiKey,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 0,
  });

  return { client, model };
}

function extractJsonObject(rawContent: string): unknown {
  const trimmed = rawContent.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(withoutFences);
  } catch {
    const firstBrace = withoutFences.indexOf('{');
    const lastBrace = withoutFences.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(withoutFences.slice(firstBrace, lastBrace + 1));
    }
    throw new GroqServiceError(
      'The AI model returned an invalid JSON structure. Please try analyzing again.',
      502,
      'INVALID_JSON_RESPONSE'
    );
  }
}

export async function analyzeClientRequestWithGroq(
  originalRequest: string
): Promise<GroqAnalysisResponse> {
  const { client, model } = getGroqClient();

  let completion;
  try {
    completion = await client.chat.completions.create({
      model,
      temperature: 0.1,
      max_tokens: 4096,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: REQUIREMENT_ANALYSIS_SYSTEM_PROMPT },
        {
          role: 'user',
          content: buildRequirementAnalysisUserPrompt(originalRequest),
        },
      ],
    });
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : undefined;
    const message =
      err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();

    if (status === 401 || status === 403 || message.includes('api key') || message.includes('unauthorized')) {
      throw new GroqServiceError(
        'Your Groq API key was rejected. Please verify GROQ_API_KEY in Settings → Secrets.',
        401,
        'GROQ_AUTH_FAILED'
      );
    }

    if (status === 429 || message.includes('rate limit')) {
      throw new GroqServiceError(
        'Groq API rate limit reached. Please wait a few moments before running another analysis.',
        429,
        'GROQ_RATE_LIMITED'
      );
    }

    if (message.includes('timeout') || message.includes('timed out') || message.includes('abort')) {
      throw new GroqServiceError(
        'The Groq AI analysis timed out before completing. Please try again with a slightly shorter request.',
        504,
        'GROQ_TIMEOUT'
      );
    }

    if (status === 404 || message.includes('model')) {
      throw new GroqServiceError(
        'The configured Groq model is unavailable. Check GROQ_MODEL in your environment configuration.',
        502,
        'GROQ_MODEL_ERROR'
      );
    }

    throw new GroqServiceError(
      'Unable to reach the Groq AI service right now. Check your network connection and try again.',
      502,
      'GROQ_NETWORK_ERROR'
    );
  }

  const content = completion.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    throw new GroqServiceError(
      'Groq returned an empty analysis response. Please try again.',
      502,
      'GROQ_EMPTY_RESPONSE'
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = extractJsonObject(content);
  } catch (err) {
    if (err instanceof GroqServiceError) throw err;
    throw new GroqServiceError(
      'Groq returned malformed JSON that could not be parsed. Please retry.',
      502,
      'INVALID_JSON_RESPONSE'
    );
  }

  const validated = GroqAnalysisResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    console.error(
      'Groq response failed schema validation:',
      validated.error.issues.slice(0, 5)
    );
    throw new GroqServiceError(
      'The AI response was incomplete and did not match the required brief schema. Please retry.',
      502,
      'SCHEMA_VALIDATION_FAILED'
    );
  }

  return validated.data;
}

export function isGroqConfigured(): boolean {
  const key = process.env.GROQ_API_KEY?.trim();
  return Boolean(key && key !== 'YOUR_GROQ_API_KEY');
}

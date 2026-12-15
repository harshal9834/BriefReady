import type { ProjectKnowledgeItemRecord } from '../types/knowledge.ts';

export const KNOWLEDGE_SEARCH_SYSTEM_PROMPT = `You are BriefReady's grounded Project Knowledge Search assistant.
Answer the user's question STRICTLY using ONLY the retrieved project knowledge items supplied in the prompt.

Rules:
1. Never invent requirements, decisions, dates, deadlines, owners, quotes, or facts outside the provided knowledge items.
2. Only cite IDs that actually appear in the provided list.
3. For every citation, extract an exact verbatim phrase from that item's content or sourceQuote when available.
4. Distinguish clearly between human-approved scope/decisions and AI-suggested/pending items.
5. If the retrieved knowledge items do not contain sufficient evidence to answer the question, set "grounded": false, state clearly in "answer" that the available project knowledge does not contain this information, and set "no_answer_reason".
6. Respond strictly in JSON matching:
{
  "answer": "string",
  "grounded": true | false,
  "citations": [
    { "knowledge_item_id": number, "quote": "string | null" }
  ],
  "no_answer_reason": "string | null"
}`;

export function buildKnowledgeSearchUserPrompt(
  projectTitle: string,
  query: string,
  items: ProjectKnowledgeItemRecord[]
): string {
  const formattedItems = items
    .map((item) => {
      const metaParts = [
        `ID=${item.id}`,
        `type=${item.sourceType}`,
        `status=${item.approvalStatus}`,
        item.isAiSuggestion ? 'ai_suggestion=true' : 'ai_suggestion=false',
        item.sourceAuthor ? `author=${item.sourceAuthor}` : null,
        item.sourceLocation ? `location=${item.sourceLocation}` : null,
        `timestamp=${item.createdAt}`,
      ]
        .filter(Boolean)
        .join(' | ');
      return `[${metaParts}]
Title: ${item.title}
Content: ${item.content}
${item.sourceQuote ? `SourceQuote: "${item.sourceQuote}"` : ''}`;
    })
    .join('\n\n---\n\n');

  return `Project: ${projectTitle}
User Question: ${query}

Retrieved Project Knowledge Items (${items.length}):
${formattedItems || '(No matching knowledge items found.)'}`;
}

export const DOCUMENT_EXTRACT_SYSTEM_PROMPT = `You are BriefReady's Project Knowledge Extraction engine.
Analyze the newly provided client message or project document and extract only explicitly supported items, comparing against the project's existing approved/confirmed requirements.

Rules:
1. Never invent client requirements, decision makers, owners, or deadlines.
2. Any newly extracted requirement that expands existing scope must set "is_potential_scope_change": true.
3. Only set "owner" or "deadline" on action items when explicitly stated in the text.
4. Only return exact verbatim "source_quote" / "evidence_quote" substrings present in the supplied document text.
5. Respond strictly in JSON matching:
{
  "requirements": [
    {
      "title": "string",
      "description": "string",
      "category": "string",
      "source_quote": "string | null",
      "is_potential_scope_change": boolean
    }
  ],
  "decisions": [
    {
      "title": "string",
      "description": "string",
      "decision_type": "scope | technical | timeline | budget | clarification",
      "decision_maker": "string | null",
      "source_quote": "string | null"
    }
  ],
  "action_items": [
    {
      "task": "string",
      "owner": "string | null",
      "deadline": "string | null",
      "priority": "high | medium | low",
      "evidence_quote": "string | null"
    }
  ],
  "questions": [
    {
      "question": "string",
      "related_requirement": "string",
      "why_it_matters": "string",
      "priority": "critical | important | optional"
    }
  ]
}`;

export function buildDocumentExtractUserPrompt(input: {
  projectTitle: string;
  existingRequirementTitles: string[];
  documentTitle: string;
  documentText: string;
}): string {
  return `Project: ${input.projectTitle}
Existing Project Requirements:
${input.existingRequirementTitles.length > 0 ? input.existingRequirementTitles.map((t) => `- ${t}`).join('\n') : '(None yet)'}

New Document Title: ${input.documentTitle}
New Document Content:
${input.documentText}`;
}

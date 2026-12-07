import { jsPDF } from 'jspdf';
import type { ProjectBriefRecord } from '../types/briefready.ts';

export function formatBriefAsPlainText(brief: ProjectBriefRecord): string {
  const lines: string[] = [];

  lines.push(brief.projectTitle.toUpperCase());
  lines.push('='.repeat(Math.min(60, brief.projectTitle.length)));
  lines.push('');

  lines.push('1. PROJECT OVERVIEW');
  lines.push(brief.projectOverview || 'To Be Confirmed');
  lines.push('');

  lines.push('2. PROJECT OBJECTIVES');
  if (brief.projectObjectives.length === 0) {
    lines.push('- To Be Confirmed');
  } else {
    brief.projectObjectives.forEach((obj) => lines.push(`- ${obj}`));
  }
  lines.push('');

  lines.push('3. CONFIRMED SCOPE');
  if (brief.confirmedScope.length === 0) {
    lines.push('- No confirmed scope items recorded yet.');
  } else {
    brief.confirmedScope.forEach((item) => {
      const tag = item.sourceType === 'ai_suggestion' ? '[AI Suggestion]' : '[Confirmed]';
      lines.push(`- ${item.title} ${tag} (${item.category})`);
      if (item.description) lines.push(`  ${item.description}`);
      if (item.sourceQuote) lines.push(`  Evidence: "${item.sourceQuote}"`);
    });
  }
  lines.push('');

  lines.push('4. FUNCTIONAL REQUIREMENTS');
  if (brief.functionalRequirements.length === 0) {
    lines.push('- To Be Confirmed');
  } else {
    brief.functionalRequirements.forEach((req) => {
      const statusLabel = req.status === 'confirmed' ? 'Confirmed' : 'To Be Confirmed';
      lines.push(`- ${req.title} [${statusLabel}]`);
      if (req.description) lines.push(`  ${req.description}`);
      if (req.sourceQuote) lines.push(`  Evidence: "${req.sourceQuote}"`);
    });
  }
  lines.push('');

  lines.push('5. NON-FUNCTIONAL REQUIREMENTS');
  if (brief.nonFunctionalRequirements.length === 0) {
    lines.push('- None explicitly stated in the original client request (To Be Confirmed).');
  } else {
    brief.nonFunctionalRequirements.forEach((req) => {
      const statusLabel = req.status === 'confirmed' ? 'Confirmed' : 'To Be Confirmed';
      lines.push(`- ${req.title} [${statusLabel}]: ${req.description}`);
      if (req.sourceQuote) lines.push(`  Evidence: "${req.sourceQuote}"`);
    });
  }
  lines.push('');

  lines.push('6. DELIVERABLES CHECKLIST');
  if (brief.deliverablesChecklist.length === 0) {
    lines.push('- To Be Confirmed');
  } else {
    brief.deliverablesChecklist.forEach((d) => {
      const box = d.completed ? '[x]' : '[ ]';
      const tag = d.sourceType === 'ai_suggestion' ? ' (AI Suggestion)' : '';
      lines.push(`${box} ${d.label}${tag}`);
    });
  }
  lines.push('');

  lines.push('7. CONSTRAINTS & RESPONSIBILITIES');
  brief.constraintsAndResponsibilities.forEach((c) => {
    const statusLabel = c.status === 'confirmed' ? 'Confirmed' : 'To Be Confirmed';
    lines.push(`- ${c.area} [${statusLabel}]: ${c.detail}`);
  });
  lines.push('');

  lines.push('8. UNRESOLVED DECISIONS');
  if (brief.unresolvedDecisions.length === 0) {
    lines.push('- None');
  } else {
    brief.unresolvedDecisions.forEach((u) => {
      lines.push(`- ${u.topic} [To Be Confirmed]`);
      if (u.reason) lines.push(`  ${u.reason}`);
    });
  }
  lines.push('');

  lines.push('9. CLIENT CLARIFICATION QUESTIONS');
  if (brief.clientClarificationQuestions.length === 0) {
    lines.push('- None');
  } else {
    brief.clientClarificationQuestions.forEach((q, idx) => {
      const state = q.isResolved ? 'Resolved' : q.priority.toUpperCase();
      lines.push(`${idx + 1}. [${state}] ${q.question} (Related: ${q.relatedRequirement})`);
    });
  }

  return lines.join('\n');
}

export function downloadBriefAsPdf(brief: ProjectBriefRecord): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 52;
  const maxWidth = pageWidth - marginX * 2;
  let y = 56;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 54) {
      doc.addPage();
      y = 56;
    }
  };

  const addWrappedText = (
    text: string,
    opts: {
      fontSize?: number;
      bold?: boolean;
      color?: [number, number, number];
      indent?: number;
      gapAfter?: number;
    } = {}
  ) => {
    const {
      fontSize = 10,
      bold = false,
      color = [15, 23, 42],
      indent = 0,
      gapAfter = 6,
    } = opts;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const wrapped = doc.splitTextToSize(text, maxWidth - indent) as string[];
    const lineHeight = fontSize * 1.45;
    for (const line of wrapped) {
      ensureSpace(lineHeight + 4);
      doc.text(line, marginX + indent, y);
      y += lineHeight;
    }
    y += gapAfter;
  };

  const addSectionHeading = (title: string) => {
    ensureSpace(34);
    y += 8;
    doc.setDrawColor(230, 226, 238);
    doc.line(marginX, y - 4, pageWidth - marginX, y - 4);
    y += 12;
    addWrappedText(title, {
      fontSize: 12.5,
      bold: true,
      color: [76, 29, 149],
      gapAfter: 6,
    });
  };

  // Document Header
  addWrappedText('BriefReady — Project Brief', {
    fontSize: 9.5,
    bold: true,
    color: [100, 116, 139],
    gapAfter: 4,
  });
  addWrappedText(brief.projectTitle, {
    fontSize: 20,
    bold: true,
    color: [15, 23, 42],
    gapAfter: 4,
  });
  addWrappedText(
    `Updated ${new Date(brief.updatedAt).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })}`,
    {
      fontSize: 9.5,
      color: [100, 116, 139],
      gapAfter: 12,
    }
  );

  // 1. Project Overview
  addSectionHeading('1. Project Overview');
  addWrappedText(brief.projectOverview || 'To Be Confirmed');

  // 2. Project Objectives
  addSectionHeading('2. Project Objectives');
  if (brief.projectObjectives.length === 0) {
    addWrappedText('To Be Confirmed', { color: [100, 116, 139] });
  } else {
    brief.projectObjectives.forEach((obj) => {
      addWrappedText(`• ${obj}`, { indent: 6, gapAfter: 4 });
    });
  }

  // 3. Confirmed Scope
  addSectionHeading('3. Confirmed Scope');
  if (brief.confirmedScope.length === 0) {
    addWrappedText('No confirmed scope items recorded yet.', {
      color: [100, 116, 139],
    });
  } else {
    brief.confirmedScope.forEach((item) => {
      const label =
        item.sourceType === 'ai_suggestion' ? 'AI Suggestion' : 'Confirmed';
      addWrappedText(`${item.title} (${label} · ${item.category})`, {
        bold: true,
        gapAfter: 2,
      });
      if (item.description) {
        addWrappedText(item.description, { indent: 10, gapAfter: 2 });
      }
      if (item.sourceQuote) {
        addWrappedText(`Source evidence: "${item.sourceQuote}"`, {
          fontSize: 9,
          color: [71, 85, 105],
          indent: 10,
          gapAfter: 8,
        });
      }
    });
  }

  // 4. Functional Requirements
  addSectionHeading('4. Functional Requirements');
  if (brief.functionalRequirements.length === 0) {
    addWrappedText('To Be Confirmed', { color: [100, 116, 139] });
  } else {
    brief.functionalRequirements.forEach((req) => {
      const status =
        req.status === 'confirmed' ? 'Confirmed' : 'To Be Confirmed';
      addWrappedText(`${req.title} — ${status}`, { bold: true, gapAfter: 2 });
      if (req.description) {
        addWrappedText(req.description, { indent: 10, gapAfter: 2 });
      }
      if (req.sourceQuote) {
        addWrappedText(`Source evidence: "${req.sourceQuote}"`, {
          fontSize: 9,
          color: [71, 85, 105],
          indent: 10,
          gapAfter: 8,
        });
      }
    });
  }

  // 5. Non-Functional Requirements
  addSectionHeading('5. Non-Functional Requirements');
  if (brief.nonFunctionalRequirements.length === 0) {
    addWrappedText(
      'None explicitly stated in the original client request (To Be Confirmed).',
      { color: [100, 116, 139] }
    );
  } else {
    brief.nonFunctionalRequirements.forEach((req) => {
      const status =
        req.status === 'confirmed' ? 'Confirmed' : 'To Be Confirmed';
      addWrappedText(`${req.title} — ${status}`, { bold: true, gapAfter: 2 });
      if (req.description) {
        addWrappedText(req.description, { indent: 10, gapAfter: 6 });
      }
    });
  }

  // 6. Deliverables Checklist
  addSectionHeading('6. Deliverables Checklist');
  if (brief.deliverablesChecklist.length === 0) {
    addWrappedText('To Be Confirmed', { color: [100, 116, 139] });
  } else {
    brief.deliverablesChecklist.forEach((item) => {
      const mark = item.completed ? '[x]' : '[ ]';
      const suffix =
        item.sourceType === 'ai_suggestion' ? ' (AI Suggestion)' : '';
      addWrappedText(`${mark} ${item.label}${suffix}`, {
        indent: 6,
        gapAfter: 4,
      });
    });
  }

  // 7. Constraints and Responsibilities
  addSectionHeading('7. Constraints and Responsibilities');
  brief.constraintsAndResponsibilities.forEach((c) => {
    const status = c.status === 'confirmed' ? 'Confirmed' : 'To Be Confirmed';
    addWrappedText(`${c.area} (${status})`, { bold: true, gapAfter: 2 });
    addWrappedText(c.detail, { indent: 10, gapAfter: 6 });
  });

  // 8. Unresolved Decisions
  addSectionHeading('8. Unresolved Decisions');
  if (brief.unresolvedDecisions.length === 0) {
    addWrappedText('No unresolved decisions remaining.', {
      color: [21, 128, 61],
    });
  } else {
    brief.unresolvedDecisions.forEach((u) => {
      addWrappedText(`${u.topic} — To Be Confirmed`, {
        bold: true,
        color: [180, 83, 9],
        gapAfter: 2,
      });
      if (u.reason) {
        addWrappedText(u.reason, { indent: 10, gapAfter: 6 });
      }
    });
  }

  // 9. Client Clarification Questions
  addSectionHeading('9. Client Clarification Questions');
  if (brief.clientClarificationQuestions.length === 0) {
    addWrappedText('No open client clarification questions.', {
      color: [100, 116, 139],
    });
  } else {
    brief.clientClarificationQuestions.forEach((q, idx) => {
      const tag = q.isResolved ? 'Resolved' : q.priority.toUpperCase();
      addWrappedText(`${idx + 1}. [${tag}] ${q.question}`, {
        bold: !q.isResolved,
        gapAfter: 2,
      });
      addWrappedText(`Related requirement: ${q.relatedRequirement}`, {
        fontSize: 9,
        color: [71, 85, 105],
        indent: 14,
        gapAfter: 6,
      });
    });
  }

  const slug = brief.projectTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'project-brief';
  doc.save(`${slug}-briefready.pdf`);
}

import type { AnalysisResult, BriefFieldValue } from '../types/brief';
import { computeMetrics } from './analyzer';
import { formatSpanCoord } from './spanVerifier';

function fieldLine(field: BriefFieldValue): string {
  const val = field.status === 'confirmed' && field.value ? field.value : 'To be confirmed';
  const badge = field.status === 'confirmed' ? (field.editedByHuman ? '[Human Confirmed]' : '[Confirmed]') : '[TBC]';
  return `- **${field.label}:** ${val} ${badge}`;
}

export function buildMarkdownBrief(result: AnalysisResult): string {
  const metrics = computeMetrics(result);
  const lines: string[] = [
    '# Project Brief Draft — Aki Helper',
    '',
    `> Clarity Score: **${metrics.clarityScore}%** | Confirmed: **${metrics.confirmedCount}** | Unclear: **${metrics.unclearCount}** | Missing: **${metrics.missingCount}** | Quotes Verified: **${metrics.verifiedQuotes}/${metrics.totalQuotes}**`,
    '',
    '## Original Request (Verbatim)',
    `> ${result.sourceText.replace(/\n+/g, '\n> ')}`,
    '',
    '## Canonical Brief (Only Confirmed Details)',
    ...Object.values(result.fields).map(fieldLine),
    '',
    '## Confirmed Requirements',
  ];

  const confirmed = result.items.filter((i) => i.status === 'confirmed');
  if (confirmed.length === 0) {
    lines.push('- *None confirmed yet — clarify the questions below before starting work.*');
  } else {
    for (const i of confirmed) {
      const quoteStr = i.quote ? ` — Quote: "${i.quote}" (${formatSpanCoord(i.span)})` : '';
      lines.push(`- ${i.title}${quoteStr}`);
    }
  }

  lines.push('', '## Unclear Wording & Missing Decisions');
  const open = result.items.filter((i) => i.status !== 'confirmed');
  for (const i of open) {
    const tag = i.status === 'unclear' ? 'UNCLEAR' : 'MISSING';
    const quoteStr = i.quote ? ` ("${i.quote}")` : '';
    lines.push(`- **[${tag}]** ${i.title}${quoteStr} — ${i.detail}`);
  }

  lines.push('', '## Deliverables Checklist');
  for (const d of result.deliverables) {
    const box = d.completed ? 'x' : ' ';
    const owner = d.owner === 'tbc' ? 'Owner: To be confirmed' : `Owner: ${d.owner.toUpperCase()}`;
    const state = d.status === 'tbc' ? ' [To be confirmed]' : '';
    lines.push(`- [${box}] ${d.title}${state} *(${owner})*`);
  }

  const answeredQs = result.questions.filter((q) => q.answerNote && q.answerNote.trim());
  if (answeredQs.length > 0) {
    lines.push('', '## Client Answers Recorded');
    answeredQs.forEach((q) => {
      lines.push(`- **Q:** ${q.text}\n  **A:** ${q.answerNote}`);
    });
  }

  const includedQs = result.questions.filter((q) => q.included);
  lines.push('', '## Questions for the Client');
  if (includedQs.length === 0) {
    lines.push('- No client questions selected.');
  } else {
    includedQs.forEach((q, idx) => {
      lines.push(`${idx + 1}. **[${q.priority.toUpperCase()}]** ${q.text}`);
    });
  }

  lines.push(
    '',
    '---',
    '*Generated locally with Aki Helper. Unresolved items are marked "To be confirmed" and never invented.*'
  );
  return lines.join('\n');
}

export function buildClientChatMessage(result: AnalysisResult): string {
  const includedQs = result.questions.filter((q) => q.included);
  const confirmed = result.items.filter((i) => i.status === 'confirmed').slice(0, 4);

  const lines: string[] = [
    'Hey! Thanks for sharing the project request. To make sure we build exactly what you expect (no surprises later), here is what I have confirmed so far:',
    '',
  ];

  if (confirmed.length > 0) {
    for (const c of confirmed) {
      lines.push(`• ${c.title.replace(/^Core deliverable:\s*/i, '')}`);
    }
    lines.push('');
  }

  lines.push(
    'Before locking scope and timeline, could you quickly clarify these few points?'
  );
  lines.push('');

  if (includedQs.length === 0) {
    lines.push('No open questions remaining — ready to confirm and kick off!');
  } else {
    includedQs.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.text}`);
    });
  }

  lines.push('', 'Once confirmed, I’ll send over the final checklist and exact schedule. Thanks!');
  return lines.join('\n');
}

export function buildEmailDraft(result: AnalysisResult): string {
  const title = result.fields.projectTitle.value ?? 'your project request';
  const body = buildClientChatMessage(result);
  return [
    `Subject: Quick clarifications before we start — ${title}`,
    '',
    'Hi,',
    '',
    body.replace(/^Hey!\s*/i, ''),
    '',
    'Best regards,',
    '[Your Name]',
  ].join('\n');
}

export function buildPlainTextSummary(result: AnalysisResult): string {
  return buildMarkdownBrief(result)
    .replace(/\*\*/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/^>\s*/gm, '');
}

export function buildJsonAuditBundle(result: AnalysisResult): string {
  const metrics = computeMetrics(result);
  return JSON.stringify(
    {
      schema: 'aki-helper.audit.v1',
      analyzedAt: result.analyzedAt,
      engineUsed: result.engineUsed,
      metrics,
      sourceText: result.sourceText,
      items: result.items,
      vagueFlags: result.vagueFlags,
      deliverables: result.deliverables,
      questions: result.questions,
      canonicalBrief: result.fields,
      rejectedUnverifiedClaims: result.rejectedClaims,
    },
    null,
    2
  );
}

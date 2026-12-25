import { VAGUE_LEXICON } from '../data/vagueLexicon';
import type {
  AnalysisMetrics,
  AnalysisResult,
  BriefCategory,
  BriefFieldValue,
  BriefItem,
  CanonicalBriefFields,
  ClientQuestion,
  DeliverableItem,
  QuestionPriority,
  VagueFlag,
} from '../types/brief';
import { verifyQuoteSpan } from './spanVerifier';

function uid(prefix: string, idx: number): string {
  return `${prefix}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
}

function splitSentences(text: string): Array<{ text: string; start: number; end: number }> {
  const results: Array<{ text: string; start: number; end: number }> = [];
  const regex = /[^.!?\n]+(?:[.!?]+|$)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const trimmedLeading = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed.length >= 2) {
      results.push({
        text: trimmed,
        start: match.index + trimmedLeading,
        end: match.index + trimmedLeading + trimmed.length,
      });
    }
  }
  return results;
}

function detectVagueFlags(text: string): VagueFlag[] {
  const flags: VagueFlag[] = [];
  const seenRanges: Array<[number, number]> = [];
  let count = 0;

  for (const entry of VAGUE_LEXICON) {
    entry.pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = entry.pattern.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      const overlaps = seenRanges.some(([s, e]) => start < e && end > s);
      if (!overlaps) {
        seenRanges.push([start, end]);
        flags.push({
          id: uid('vague', ++count),
          term: m[0],
          start,
          end,
          category: entry.category,
          whyVague: entry.whyVague,
          clarifiesWith: entry.clarifiesWith,
          severity: entry.severity,
        });
      }
    }
  }

  return flags.sort((a, b) => a.start - b.start);
}

function makeItem(
  sourceText: string,
  partial: Omit<BriefItem, 'id' | 'span' | 'verification' | 'humanEdited' | 'sourceEngine'>,
  idx: number,
  preferredStart?: number
): BriefItem {
  const span = partial.quote ? verifyQuoteSpan(sourceText, partial.quote, preferredStart) : null;
  const verification =
    partial.status === 'missing'
      ? 'gap'
      : span
        ? 'verified'
        : partial.quote
          ? 'unverified'
          : 'gap';
  return {
    ...partial,
    id: uid('item', idx),
    quote: span ? span.matchedText : partial.quote,
    span,
    verification,
    humanEdited: false,
    sourceEngine: 'local',
  };
}

function cleanSnippet(s: string, maxLen = 140): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return t.length <= maxLen ? t : `${t.slice(0, maxLen - 1).trimEnd()}…`;
}

function titleCase(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
}

// Rule-based analyzer: extracts confirmed facts, vague wording, missing details,
// editable deliverables, and prioritized client questions without external calls.
export function analyzeRequest(rawText: string): AnalysisResult {
  const sourceText = rawText.trim();
  const sentences = splitSentences(sourceText);
  const vagueFlags = detectVagueFlags(sourceText);
  const items: BriefItem[] = [];
  let seq = 0;

  const findQuoteForRegex = (re: RegExp): { match: RegExpExecArray; sentence: string } | null => {
    re.lastIndex = 0;
    const m = re.exec(sourceText);
    if (!m) return null;
    const containing =
      sentences.find((s) => m.index >= s.start && m.index < s.end)?.text ?? m[0];
    return { match: m, sentence: containing };
  };

  // Track which major project dimensions are covered
  const covered = new Set<BriefCategory>();

  // 1. Core Deliverable / Project Type
  const deliverableMatch = findQuoteForRegex(
    /\b(?:build|create|need|want|make|develop|design|launch|redesign)\b[^.!?\n]{0,65}\b(?:website redesign|website|web app|landing page|online store|e-?commerce store|store|saas dashboard|dashboard|mobile app|app|platform|portal|marketplace|api|bot|portfolio|crm|tool|system|site)\b/i
  );
  let detectedProjectType = 'Project deliverable';
  if (deliverableMatch) {
    const rawPhrase = deliverableMatch.match[0];
    const typeHit =
      /\b(website redesign|website|web app|landing page|online store|e-?commerce store|store|saas dashboard|dashboard|mobile app|app|platform|portal|marketplace|api|bot|portfolio|crm|tool|system|site)\b/i.exec(
        rawPhrase
      );
    detectedProjectType = typeHit ? titleCase(typeHit[1]) : 'Project deliverable';

    // Check for explicit brand/client name in same sentence
    const brandHit =
      /\b(?:for|called)\s+([A-Z][A-Za-z0-9&']+(?:\s+[A-Z][A-Za-z0-9&']+){0,3})/.exec(
        deliverableMatch.sentence
      ) || /\(([A-Z][A-Za-z0-9&'\s]{1,28})\)/.exec(sourceText);

    const label = brandHit
      ? `${detectedProjectType} for ${brandHit[1].trim()}`
      : detectedProjectType;

    items.push(
      makeItem(
        sourceText,
        {
          category: 'deliverable',
          title: `Core deliverable: ${label}`,
          detail: `The request explicitly asks for a ${detectedProjectType.toLowerCase()}${
            brandHit ? ` for ${brandHit[1].trim()}` : ''
          }.`,
          status: 'confirmed',
          quote: rawPhrase,
          rationale: 'Explicit artifact type stated directly in the request.',
          questionHint: '',
        },
        ++seq,
        deliverableMatch.match.index
      )
    );
    covered.add('deliverable');
  } else {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'deliverable',
          title: 'Primary deliverable not clearly specified',
          detail: 'No concrete product format (website, mobile app, dashboard, API, etc.) is explicitly named.',
          status: 'missing',
          quote: null,
          rationale: 'Cannot estimate build effort without agreeing on what artifact is being delivered.',
          questionHint: 'What exact deliverable do you need for v1 (e.g., marketing website, web app, mobile app, or redesign)?',
        },
        ++seq
      )
    );
  }

  // 2. Pages / Scope / SKU count
  const pagesMatch = findQuoteForRegex(
    /\b\d+\s*(?:pages?|screens?|views?|skus?|products?|sections?|templates?|modules?|endpoints?)\b(?:\s*[:—-]\s*[^.!?\n]+)?/i
  );
  if (pagesMatch) {
    const raw = pagesMatch.match[0].replace(/,\s*and\s*$/i, '').trim();
    const isApprox = /\b(around|roughly|approx|about|few|some|maybe|\+)\b/i.test(
      pagesMatch.sentence.slice(0, pagesMatch.sentence.length)
    );
    items.push(
      makeItem(
        sourceText,
        {
          category: 'pages',
          title: isApprox ? `Approximate scope count: ${cleanSnippet(raw, 60)}` : `Explicit scope count: ${cleanSnippet(raw, 60)}`,
          detail: isApprox
            ? 'A numeric scope count is mentioned alongside approximate wording; confirm the final hard cap.'
            : 'Exact count of pages, screens, or SKUs is specified in the request.',
          status: isApprox ? 'unclear' : 'confirmed',
          quote: raw,
          rationale: isApprox
            ? 'Approximate wording leaves the upper limit unsettled.'
            : 'Concrete countable scope item directly stated.',
          questionHint: isApprox
            ? `Is "${cleanSnippet(raw, 40)}" the final exact count for v1, or could more be added?`
            : '',
        },
        ++seq,
        pagesMatch.match.index
      )
    );
    covered.add('pages');
  } else {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'pages',
          title: 'Page count, screens, or scope size missing',
          detail: 'To be confirmed — the request does not say how many pages, screens, workflows, or items belong in v1.',
          status: 'missing',
          quote: null,
          rationale: 'Scope size is the primary driver of timeline, pricing, and design effort.',
          questionHint: 'How many pages or core screens do you need at launch, and can you list them?',
        },
        ++seq
      )
    );
  }

  // 3. Explicit Features / Functional Requirements
  const featurePatterns: RegExp[] = [
    /\b(?:it should have|must include|should include|needs? to include|features? include|with)\s+([^.!?\n]{6,160})/gi,
  ];
  const featureHits: Array<{ text: string; index: number }> = [];
  for (const fp of featurePatterns) {
    let m: RegExpExecArray | null;
    while ((m = fp.exec(sourceText)) !== null) {
      const captured = m[0].trim();
      // Ignore pure "with our logo" style brand mentions if already tiny
      if (/^with\s+(?:a|an|the|our|my)\s+(?:logo|brand|modern|simple|clean)\b/i.test(captured)) {
        continue;
      }
      // Split out list items if phrase is specifically listing features after "should have" / "with"
      const body = m[1].trim();
      const parts = body
        .split(/,\s*(?:and\s+)?|\s+and\s+/i)
        .map((p) => p.replace(/^with\s+/i, '').trim())
        .filter((p) => p.length >= 3 && p.length <= 75);

      if (
        parts.length >= 2 &&
        /(login|auth|form|checkout|dashboard|upload|export|pdf|csv|notification|razorpay|stripe|payment|invoice|search|filter|role|pincode|delivery|booking|appointment|admin|analytics|chat|cart|signup)/i.test(
          body
        )
      ) {
        let searchCursor = m.index;
        for (const p of parts) {
          // Skip pure page-count headers or pure page names already captured under 'pages'
          if (/^\d+\s*(?:pages?|screens?|views?|skus?)\b/i.test(p)) continue;
          if (/^(home|services|doctors|pricing|about|blog|faq|contact)$/i.test(p)) continue;
          // If a clause embeds "Contact with an appointment request form", trim to the feature itself
          const subFeatureMatch = /^contact\s+with\s+(.+)$/i.exec(p);
          const cleanP = subFeatureMatch ? subFeatureMatch[1].trim() : p;
          if (cleanP.length < 3) continue;

          const isTentative = /\b(maybe|later|possibly|nice to have|if possible)\b/i.test(cleanP);
          const isVagueFeat = /\b(real[- ]time|simple|basic|scalable|smart|ai)\b/i.test(cleanP);
          const foundIdx = sourceText.toLowerCase().indexOf(cleanP.toLowerCase(), searchCursor);
          const anchor = foundIdx !== -1 ? foundIdx : m.index;
          if (foundIdx !== -1) searchCursor = foundIdx + cleanP.length;

          featureHits.push({ text: cleanP, index: anchor });
          items.push(
            makeItem(
              sourceText,
              {
                category: 'feature',
                title: isTentative
                  ? `Deferred/unclear feature: ${titleCase(cleanP)}`
                  : isVagueFeat
                    ? `Feature needs detail: ${titleCase(cleanP)}`
                    : `Feature: ${titleCase(cleanP)}`,
                detail: isTentative
                  ? 'Tentative phrasing makes v1 inclusion ambiguous.'
                  : isVagueFeat
                    ? 'Named feature uses ambiguous technical or scope language — define exact behavior.'
                    : `Explicitly requested functional capability.`,
                status: isTentative || isVagueFeat ? 'unclear' : 'confirmed',
                quote: cleanP,
                rationale: isTentative
                  ? 'Contains hedging language ("maybe"/"later").'
                  : isVagueFeat
                    ? 'Performance or complexity threshold is unstated.'
                    : 'Directly listed as a required capability in the request.',
                questionHint: isTentative
                  ? `Should "${cleanP}" be included in v1 or explicitly deferred to phase 2?`
                  : isVagueFeat
                    ? `What exact behavior or latency target defines "${cleanP}"?`
                    : '',
              },
              ++seq,
              anchor
            )
          );
          covered.add('feature');
        }
      } else if (
        /(form|checkout|login|upload|export|invoice|booking|appointment|payment|cart|dashboard|alert|track|razorpay|stripe)/i.test(
          body
        )
      ) {
        const containingSentence =
          sentences.find((s) => m!.index >= s.start && m!.index < s.end)?.text ?? m[0];
        const isTentative = /\b(maybe|later|possibly|nice to have|if possible)\b/i.test(
          containingSentence
        );
        const cleanBody = cleanSnippet(body, 90);
        featureHits.push({ text: cleanBody, index: m.index });
        items.push(
          makeItem(
            sourceText,
            {
              category: isTentative ? 'integration' : 'feature',
              title: isTentative
                ? `Deferred/unclear integration: ${titleCase(cleanBody)}`
                : `Feature: ${titleCase(cleanBody)}`,
              detail: isTentative
                ? 'Tentative phrasing ("maybe"/"later") leaves v1 inclusion unsettled.'
                : 'Functional requirement stated directly in the request.',
              status: isTentative ? 'unclear' : 'confirmed',
              quote: m[0],
              rationale: isTentative
                ? 'Sentence uses hedging language indicating optional or future scope.'
                : 'Explicit action or workflow specified.',
              questionHint: isTentative
                ? `Is "${cleanBody}" required for v1 launch or strictly phase 2?`
                : '',
            },
            ++seq,
            m.index
          )
        );
        covered.add(isTentative ? 'integration' : 'feature');
      }
    }
  }

  // Catch standalone tentative "Maybe integrate..." sentences
  const maybeMatch = findQuoteForRegex(
    /\b(?:maybe|possibly|later|if possible|nice to have)\b[^.!?\n]{3,90}/i
  );
  if (maybeMatch) {
    const alreadyQuoted = featureHits.some((f) =>
      maybeMatch.match[0].toLowerCase().includes(f.text.toLowerCase())
    );
    if (!alreadyQuoted) {
      items.push(
        makeItem(
          sourceText,
          {
            category: 'integration',
            title: `Unsettled optional scope: ${cleanSnippet(maybeMatch.match[0], 56)}`,
            detail: 'Marked as tentative — cannot be committed to v1 without explicit confirmation.',
            status: 'unclear',
            quote: maybeMatch.match[0],
            rationale: 'Tentative words ("maybe", "later") signal an undecided requirement.',
            questionHint: `Is "${cleanSnippet(maybeMatch.match[0], 60)}" part of v1 launch or strictly phase 2?`,
          },
          ++seq,
          maybeMatch.match.index
        )
      );
      covered.add('integration');
    }
  }

  if (!covered.has('feature')) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'feature',
          title: 'Core features & user actions missing',
          detail: 'To be confirmed — no specific features (forms, login, checkout, CMS, booking, etc.) are defined.',
          status: 'missing',
          quote: null,
          rationale: 'A brief cannot estimate logic, state, or testing work without knowing what users must actually do.',
          questionHint: 'What are the 3–5 must-have actions a visitor or user needs to complete on day one?',
        },
        ++seq
      )
    );
  }

  // 4. Target Audience / Users (prefer explicit "targeting ..." first)
  const audienceMatch =
    findQuoteForRegex(
      /\btargeting\s+([A-Za-z][A-Za-z0-9\s-]{2,48}?(?:buyers|managers|teams|students|patients|clinics|owners|customers|users|founders|freelancers|merchants|shoppers|agencies|parents|teachers|doctors|developers|admins|businesses)(?:\s+in\s+[A-Z][A-Za-z]+)?)/i
    ) ||
    findQuoteForRegex(
      /\bfor\s+([A-Za-z][A-Za-z0-9\s-]{2,34}?(?:buyers|managers|teams|students|patients|clinics|owners|customers|users|founders|freelancers|merchants|shoppers|agencies|parents|teachers|doctors|developers|admins|businesses)(?:\s+in\s+[A-Z][A-Za-z]+)?)/i
    );
  if (audienceMatch) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'audience',
          title: `Target audience: ${cleanSnippet(audienceMatch.match[1], 60)}`,
          detail: 'Explicitly identifies the intended user group and/or region.',
          status: 'confirmed',
          quote: audienceMatch.match[0],
          rationale: 'Audience is named verbatim in the request.',
          questionHint: '',
        },
        ++seq,
        audienceMatch.match.index
      )
    );
    covered.add('audience');
  } else {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'audience',
          title: 'Target audience not stated',
          detail: 'To be confirmed — who will actually use this product, and what problem should it solve for them first?',
          status: 'missing',
          quote: null,
          rationale: 'Copy, navigation, accessibility, and mobile priorities depend on the target user.',
          questionHint: 'Who is the primary audience, and what is the #1 action you want them to take?',
        },
        ++seq
      )
    );
  }

  // 5. Content & Responsibility Ownership
  const contentMatch = findQuoteForRegex(
    /\b(?:i|we|our\s+[a-z]+|my\s+[a-z]+|client|team)\s+will\s+(?:provide|send|supply|share|write|upload|deliver)\s+([^.!?\n]{3,90})/i
  );
  if (contentMatch) {
    const hasRelativeDate = /\b(next week|this week|soon|later|asap)\b/i.test(contentMatch.match[0]);
    items.push(
      makeItem(
        sourceText,
        {
          category: 'responsibility',
          title: `Client content responsibility stated`,
          detail: `Client side committed to supplying: ${cleanSnippet(contentMatch.match[1], 80)}.`,
          status: hasRelativeDate ? 'unclear' : 'confirmed',
          quote: contentMatch.match[0],
          rationale: hasRelativeDate
            ? 'Owner is named, but the handoff date uses relative wording.'
            : 'Explicit ownership reduces launch blockers.',
          questionHint: hasRelativeDate
            ? 'What exact calendar date will those client-supplied assets arrive?'
            : '',
        },
        ++seq,
        contentMatch.match.index
      )
    );
    covered.add('content');
    covered.add('responsibility');
  }

  // Also check explicit copywriting/photo needs
  const copyNeedMatch = findQuoteForRegex(
    /\b(?:need|needs|require)\s+([^.!?\n]{0,30}\b(?:copywriting|copy|photos|photography|content|descriptions|bios|images|text)\b[^.!?\n]{0,30})/i
  );
  if (copyNeedMatch) {
    const isVague = /\b(simple|basic|tweaks?|some|few)\b/i.test(copyNeedMatch.match[0]);
    items.push(
      makeItem(
        sourceText,
        {
          category: 'content',
          title: isVague ? `Unclear content scope: ${cleanSnippet(copyNeedMatch.match[1], 48)}` : `Content task: ${cleanSnippet(copyNeedMatch.match[1], 48)}`,
          detail: isVague
            ? 'Copy or asset work is requested without defining volume or revision limit.'
            : 'Content creation or editing need is explicitly flagged.',
          status: 'unclear',
          quote: copyNeedMatch.match[0],
          rationale: 'Content scope often becomes a hidden bottleneck if authorship and length are unset.',
          questionHint: 'Who is writing final copy and supplying media — and how many pages/assets are included?',
        },
        ++seq,
        copyNeedMatch.match.index
      )
    );
    covered.add('content');
  }

  if (!covered.has('content')) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'content',
          title: 'Content & asset ownership missing',
          detail: 'To be confirmed — it is unclear who supplies final copy, photos, product data, and legal pages.',
          status: 'missing',
          quote: null,
          rationale: 'Missing client content is one of the top causes of missed launch dates.',
          questionHint: 'Will you provide all final text, images, and legal pages, or should we budget content creation?',
        },
        ++seq
      )
    );
  }

  // 6. Brand Assets / Aesthetic Direction
  const logoMatch = findQuoteForRegex(
    /\b(?:already have|have)\s+(?:a|an|our)\s+(?:logo|brand kit|design system|figma|brand guidelines|colors?|identity)\b/i
  );
  if (logoMatch) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'brand',
          title: 'Existing brand asset available',
          detail: 'Client confirms existing brand material is ready.',
          status: 'confirmed',
          quote: logoMatch.match[0],
          rationale: 'Reduces discovery and identity design effort.',
          questionHint: '',
        },
        ++seq,
        logoMatch.match.index
      )
    );
    covered.add('brand');
  }

  const styleVague = vagueFlags.find((f) => f.category === 'aesthetic');
  if (styleVague) {
    const surrounding =
      sentences.find((s) => styleVague.start >= s.start && styleVague.start < s.end)?.text ??
      styleVague.term;
    items.push(
      makeItem(
        sourceText,
        {
          category: 'brand',
          title: `Visual direction unclear ("${styleVague.term}")`,
          detail: styleVague.whyVague,
          status: 'unclear',
          quote: styleVague.term,
          rationale: `Subjective descriptor found in: "${cleanSnippet(surrounding, 72)}"`,
          questionHint: styleVague.clarifiesWith,
        },
        ++seq,
        styleVague.start
      )
    );
    covered.add('brand');
  }

  if (!covered.has('brand')) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'brand',
          title: 'Brand assets & design references missing',
          detail: 'To be confirmed — no logo, color palette, typography, or style references are mentioned.',
          status: 'missing',
          quote: null,
          rationale: 'Design iterations multiply when visual direction is guessed.',
          questionHint: 'Do you already have a logo/brand guide, or 2–3 reference sites whose look matches what you want?',
        },
        ++seq
      )
    );
  }

  // 7. Deadline / Timeline (prioritize explicit launch/deadline phrases over asset handoff dates)
  const explicitDateMatch =
    findQuoteForRegex(
      /\b(?:hard deadline|target launch|deadline|launch(?:\s+by)?|due)\s*(?:is|of|:|—|-)?\s*(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/i
    ) ||
    findQuoteForRegex(
      /\bby\s+(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/i
    );
  const vagueTimeline =
    vagueFlags.find((f) => f.category === 'timeline' && /\b(asap|quickly|soon)\b/i.test(f.term)) ||
    vagueFlags.find((f) => f.category === 'timeline');

  if (explicitDateMatch) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'deadline',
          title: `Target date: ${cleanSnippet(explicitDateMatch.match[0], 56)}`,
          detail: 'Specific calendar deadline is explicitly given.',
          status: 'confirmed',
          quote: explicitDateMatch.match[0],
          rationale: 'Concrete calendar anchor enables milestone scheduling.',
          questionHint: '',
        },
        ++seq,
        explicitDateMatch.match.index
      )
    );
    covered.add('deadline');
  }

  if (vagueTimeline && !explicitDateMatch) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'deadline',
          title: `Deadline is unclear ("${vagueTimeline.term}")`,
          detail: vagueTimeline.whyVague,
          status: 'unclear',
          quote: vagueTimeline.term,
          rationale: 'Urgency wording is present without a concrete calendar date.',
          questionHint: vagueTimeline.clarifiesWith,
        },
        ++seq,
        vagueTimeline.start
      )
    );
    covered.add('deadline');
  } else if (vagueTimeline && /\b(asap|quickly|soon)\b/i.test(vagueTimeline.term)) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'deadline',
          title: `Unbounded urgency phrase ("${vagueTimeline.term}")`,
          detail: vagueTimeline.whyVague,
          status: 'unclear',
          quote: vagueTimeline.term,
          rationale: 'Verify whether an external milestone overrides the urgency claim.',
          questionHint: vagueTimeline.clarifiesWith,
        },
        ++seq,
        vagueTimeline.start
      )
    );
  }

  if (!covered.has('deadline')) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'deadline',
          title: 'Launch date & milestones missing',
          detail: 'To be confirmed — no deadline, review checkpoint, or launch window is given.',
          status: 'missing',
          quote: null,
          rationale: 'Priority, staffing, and MVP trimming depend on the real deadline.',
          questionHint: 'What target launch date (and any event driving it) are we working toward?',
        },
        ++seq
      )
    );
  }

  // 8. Budget / Pricing
  const budgetMatch = findQuoteForRegex(
    /(?:(?:fixed|total|max|estimated)?\s*budget\s*(?:is|of|:)?\s*)?(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?(?:\s*(?:excluding|including|plus|\+|exc\.?|inc\.?)[^.!?\n]{0,36})?/i
  );
  const vagueBudget = vagueFlags.find((f) => f.category === 'budget');
  if (budgetMatch) {
    const rawBudget = budgetMatch.match[0].trim();
    const isApprox = /\b(around|roughly|approx|about|affordable|flexible)\b/i.test(
      budgetMatch.sentence
    );
    items.push(
      makeItem(
        sourceText,
        {
          category: 'budget',
          title: isApprox ? `Approximate budget: ${cleanSnippet(rawBudget, 48)}` : `Confirmed budget: ${cleanSnippet(rawBudget, 48)}`,
          detail: isApprox
            ? 'Figure is hedged with approximate wording — confirm whether it is a strict cap and what fees it covers.'
            : 'Explicit budget figure stated verbatim in the request.',
          status: isApprox ? 'unclear' : 'confirmed',
          quote: rawBudget,
          rationale: isApprox
            ? 'Hedged qualifier ("around"/"affordable") leaves ceiling uncertain.'
            : 'Concrete monetary limit directly provided.',
          questionHint: isApprox
            ? `Is ${cleanSnippet(rawBudget, 36)} a hard ceiling, and does it exclude hosting, domain, and third-party fees?`
            : '',
        },
        ++seq,
        budgetMatch.match.index
      )
    );
    covered.add('budget');
  } else if (vagueBudget) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'budget',
          title: `Budget wording unclear ("${vagueBudget.term}")`,
          detail: vagueBudget.whyVague,
          status: 'unclear',
          quote: vagueBudget.term,
          rationale: 'Price sensitivity is hinted without any numeric range.',
          questionHint: vagueBudget.clarifiesWith,
        },
        ++seq,
        vagueBudget.start
      )
    );
    covered.add('budget');
  } else {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'budget',
          title: 'Budget range & inclusions missing',
          detail: 'To be confirmed — no budget cap or fee scope (hosting, domains, APIs) is provided.',
          status: 'missing',
          quote: null,
          rationale: 'Without a range, teams risk over-engineering or proposing mismatched architectures.',
          questionHint: 'What budget range are you targeting for v1 (and should it cover domain, hosting, and maintenance)?',
        },
        ++seq
      )
    );
  }

  // 9. Platform / Stack / Technical Preferences
  const techHits = sourceText.match(
    /\b(?:react|next\.?js|vue|svelte|angular|node\.?js|python|django|fastapi|postgres(?:ql)?|mysql|mongodb|supabase|firebase|aws|vercel|cloudflare|shopify|webflow|wordpress|razorpay|stripe|tailwind|typescript|flutter|react native|ios|android)\b/gi
  );
  if (techHits && techHits.length > 0) {
    const uniqueTech = Array.from(new Set(techHits.map((t) => t)));
    // Check if mentioned as a negative constraint ("Do NOT use WordPress")
    const negMatch = findQuoteForRegex(
      /\b(?:do\s+not|don't|never|no|avoid)\s+(?:use\s+)?([^.!?\n]{2,48})/i
    );
    const positiveTech = uniqueTech.filter(
      (t) => !negMatch || !negMatch.match[0].toLowerCase().includes(t.toLowerCase())
    );
    if (positiveTech.length > 0) {
      const firstTech = positiveTech[0];
      const idx = sourceText.indexOf(firstTech);
      const sentence =
        sentences.find((s) => idx >= s.start && idx < s.end)?.text ?? firstTech;
      items.push(
        makeItem(
          sourceText,
          {
            category: 'platform',
            title: `Preferred stack / services: ${positiveTech.join(', ')}`,
            detail: 'Explicit technical stack or third-party service named in the request.',
            status: 'confirmed',
            quote: sentence.length <= 130 ? sentence : positiveTech.join(', '),
            rationale: 'Named platform/technology directly narrows architecture choices.',
            questionHint: '',
          },
          ++seq,
          idx
        )
      );
      covered.add('platform');
    }
  } else {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'platform',
          title: 'Hosting, platform & tech stack unspecified',
          detail: 'To be confirmed — no preferred CMS, stack, domain, or deployment target is named.',
          status: 'missing',
          quote: null,
          rationale: 'Affects editing workflow for non-technical clients, ongoing cost, and handoff.',
          questionHint: 'Do you have a preferred platform/hosting setup (or existing domain), and do you need to edit content yourselves?',
        },
        ++seq
      )
    );
  }

  // 10. Explicit Negative Constraints
  const negConstraintMatch = findQuoteForRegex(
    /\b(?:do\s+not|don't|must\s+not|cannot|can't|avoid|without)\s+([^.!?\n]{3,65})/i
  );
  if (negConstraintMatch) {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'constraint',
          title: `Hard constraint: ${cleanSnippet(negConstraintMatch.match[0], 56)}`,
          detail: 'Explicit exclusion/boundary prevents wasted architecture work.',
          status: 'confirmed',
          quote: negConstraintMatch.match[0],
          rationale: 'Clear negative requirement stated verbatim.',
          questionHint: '',
        },
        ++seq,
        negConstraintMatch.match.index
      )
    );
    covered.add('constraint');
  }

  // 11. Definition of Done / Acceptance Criteria
  const dodMatch = findQuoteForRegex(
    /\b(?:definition of done|acceptance criteria|success metric|measure success|convert well|lighthouse\s*\d+|kpi|ready when)\b[^.!?\n]{0,60}/i
  );
  if (dodMatch) {
    const isVague = /\b(convert well|look good|work smoothly|fast)\b/i.test(dodMatch.match[0]);
    items.push(
      makeItem(
        sourceText,
        {
          category: 'acceptance',
          title: isVague
            ? `Unmeasurable success goal: "${cleanSnippet(dodMatch.match[0], 42)}"`
            : `Acceptance target: ${cleanSnippet(dodMatch.match[0], 48)}`,
          detail: isVague
            ? 'Goal is named without a concrete number or sign-off checklist.'
            : 'Explicit completion or success criterion provided.',
          status: isVague ? 'unclear' : 'confirmed',
          quote: dodMatch.match[0],
          rationale: isVague
            ? 'Outcome sounds clear until both sides try to verify launch readiness.'
            : 'Provides a testable condition for handoff.',
          questionHint: isVague
            ? 'How will we objectively sign off on launch (e.g., tested flows, target speed score, or live conversion tracking)?'
            : '',
        },
        ++seq,
        dodMatch.match.index
      )
    );
    covered.add('acceptance');
  } else {
    items.push(
      makeItem(
        sourceText,
        {
          category: 'acceptance',
          title: 'Definition of done & handoff missing',
          detail: 'To be confirmed — no sign-off checklist, revision limit, browser support, or post-launch support terms are given.',
          status: 'missing',
          quote: null,
          rationale: 'Projects stall at 90% when "done" means different things to client and builder.',
          questionHint: 'What sign-off checklist confirms v1 is complete, and do you need post-launch maintenance or training?',
        },
        ++seq
      )
    );
  }

  // Sort items: Confirmed first -> Unclear -> Missing
  const statusOrder = { confirmed: 0, unclear: 1, missing: 2 };
  items.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

  // Synthesize Deliverables Checklist (ONLY confirmed facts active; unresolved marked TBC!)
  const deliverables: DeliverableItem[] = [];
  let delSeq = 0;

  for (const item of items) {
    if (
      item.status === 'confirmed' &&
      (item.category === 'deliverable' ||
        item.category === 'pages' ||
        item.category === 'feature' ||
        item.category === 'brand' ||
        item.category === 'constraint' ||
        item.category === 'platform')
    ) {
      deliverables.push({
        id: uid('del', ++delSeq),
        title: item.title.replace(/^(Core deliverable|Feature|Explicit scope count|Preferred stack \/ services|Hard constraint):\s*/i, ''),
        status: 'confirmed',
        owner: 'builder',
        completed: false,
        sourceItemId: item.id,
        quote: item.quote,
      });
    } else if (
      item.status === 'confirmed' &&
      item.category === 'responsibility'
    ) {
      deliverables.push({
        id: uid('del', ++delSeq),
        title: item.detail.replace(/^Client side committed to supplying:\s*/i, 'Supply: '),
        status: 'confirmed',
        owner: 'client',
        completed: false,
        sourceItemId: item.id,
        quote: item.quote,
      });
    }
  }

  // Add explicit TBC rows for missing core checklist pillars so assumptions are never hidden
  const tbcPillars: Array<{ cats: BriefCategory[]; title: string; owner: DeliverableItem['owner'] }> = [
    { cats: ['pages'], title: 'Confirm final page/screen list (To be confirmed)', owner: 'tbc' },
    { cats: ['content', 'responsibility'], title: 'Finalize copy, images & asset handoff (To be confirmed)', owner: 'tbc' },
    { cats: ['acceptance'], title: 'Sign off QA & Definition of Done (To be confirmed)', owner: 'tbc' },
  ];
  for (const p of tbcPillars) {
    const confirmedExists = items.some((i) => p.cats.includes(i.category) && i.status === 'confirmed');
    if (!confirmedExists) {
      const linked = items.find((i) => p.cats.includes(i.category));
      deliverables.push({
        id: uid('del', ++delSeq),
        title: p.title,
        status: 'tbc',
        owner: p.owner,
        completed: false,
        sourceItemId: linked?.id ?? null,
        quote: linked?.quote ?? null,
      });
    }
  }

  // Synthesize Short, Prioritized Client Questions (deduped, capped cleanly at top 8 most impactful)
  const priorityByCategory: Record<BriefCategory, QuestionPriority> = {
    deliverable: 'critical',
    pages: 'critical',
    feature: 'critical',
    deadline: 'critical',
    content: 'high',
    budget: 'high',
    acceptance: 'high',
    brand: 'high',
    responsibility: 'high',
    integration: 'normal',
    audience: 'normal',
    platform: 'normal',
    constraint: 'normal',
  };

  const questions: ClientQuestion[] = [];
  const seenQuestions = new Set<string>();
  let qSeq = 0;

  const candidates = items
    .filter((i) => i.status !== 'confirmed' && i.questionHint.trim().length > 8)
    .sort((a, b) => {
      const pOrder = { critical: 0, high: 1, normal: 2 };
      const pDiff =
        pOrder[priorityByCategory[a.category]] - pOrder[priorityByCategory[b.category]];
      if (pDiff !== 0) return pDiff;
      return a.status === 'unclear' ? -1 : 1;
    });

  for (const c of candidates) {
    const norm = c.questionHint.toLowerCase().trim();
    if (seenQuestions.has(norm)) continue;
    seenQuestions.add(norm);
    questions.push({
      id: uid('q', ++qSeq),
      priority: priorityByCategory[c.category],
      category: c.category,
      text: c.questionHint,
      linkedItemId: c.id,
      linkedQuote: c.quote,
      included: qSeq <= 7, // Default select the crisp top 7 so client messages stay short & readable
    });
  }

  // Build Canonical Editable Brief Fields using ONLY confirmed items; unresolved = TBC
  const fieldFrom = (
    key: keyof CanonicalBriefFields,
    label: string,
    cats: BriefCategory[],
    overrideValue?: string
  ): BriefFieldValue => {
    if (overrideValue) {
      return { key, label, value: overrideValue, status: 'confirmed', quote: null };
    }
    const confirmedItems = items.filter(
      (i) => cats.includes(i.category) && i.status === 'confirmed'
    );
    if (confirmedItems.length === 0) {
      return { key, label, value: null, status: 'tbc', quote: null };
    }
    return {
      key,
      label,
      value: confirmedItems
        .map((i) =>
          i.title.replace(
            /^(Core deliverable|Feature|Explicit scope count|Target audience|Target date|Confirmed budget|Preferred stack \/ services|Hard constraint|Acceptance target):\s*/i,
            ''
          )
        )
        .join('; '),
      status: 'confirmed',
      quote: confirmedItems[0].quote,
    };
  };

  const fields: CanonicalBriefFields = {
    projectTitle: fieldFrom('projectTitle', 'Project Title / Deliverable', ['deliverable']),
    summary: {
      key: 'summary',
      label: 'Confirmed Scope Summary',
      value:
        items.filter((i) => i.status === 'confirmed').length > 0
          ? `Verified request covers: ${items
              .filter((i) => i.status === 'confirmed')
              .slice(0, 4)
              .map((i) => i.title.toLowerCase())
              .join(' • ')}. Unresolved fields remain explicitly marked To be confirmed.`
          : null,
      status: items.some((i) => i.status === 'confirmed') ? 'confirmed' : 'tbc',
      quote: items.find((i) => i.status === 'confirmed')?.quote ?? null,
    },
    targetUsers: fieldFrom('targetUsers', 'Target Users / Audience', ['audience']),
    pagesOrScope: fieldFrom('pagesOrScope', 'Pages / Scope Count', ['pages']),
    keyFeatures: fieldFrom('keyFeatures', 'Confirmed Features', ['feature']),
    contentProvider: fieldFrom('contentProvider', 'Content & Asset Provider', ['responsibility', 'content']),
    brandAssets: fieldFrom('brandAssets', 'Brand Assets & Visual Direction', ['brand']),
    platformOrTech: fieldFrom('platformOrTech', 'Platform, Stack & Integrations', ['platform', 'integration']),
    deadline: fieldFrom('deadline', 'Deadline & Milestones', ['deadline']),
    budget: fieldFrom('budget', 'Budget & Fee Scope', ['budget']),
    definitionOfDone: fieldFrom('definitionOfDone', 'Definition of Done', ['acceptance']),
    constraints: fieldFrom('constraints', 'Explicit Constraints / Exclusions', ['constraint']),
  };

  return {
    id: uid('analysis', Date.now()),
    sourceText,
    items,
    vagueFlags,
    deliverables,
    questions,
    fields,
    rejectedClaims: [],
    engineUsed: 'local',
    analyzedAt: new Date().toISOString(),
  };
}

export function computeMetrics(result: AnalysisResult): AnalysisMetrics {
  const confirmedCount = result.items.filter((i) => i.status === 'confirmed').length;
  const unclearCount = result.items.filter((i) => i.status === 'unclear').length;
  const missingCount = result.items.filter((i) => i.status === 'missing').length;
  const total = Math.max(1, confirmedCount + unclearCount + missingCount);

  // Clarity score weights: Confirmed = 1.0, Unclear = 0.35, Missing = 0.0
  // Slight deduction if unverified claims exist or heavy vague word density
  const baseScore = ((confirmedCount + unclearCount * 0.35) / total) * 100;
  const clarityScore = Math.max(0, Math.min(100, Math.round(baseScore)));

  const quotedItems = result.items.filter((i) => i.quote !== null);
  const verifiedQuotes = quotedItems.filter(
    (i) => i.verification === 'verified' || i.verification === 'human-confirmed'
  ).length;

  return {
    clarityScore,
    confirmedCount,
    unclearCount,
    missingCount,
    vagueCount: result.vagueFlags.length,
    verifiedQuotes,
    totalQuotes: quotedItems.length,
    rejectedCount: result.rejectedClaims.length,
    checklistConfirmed: result.deliverables.filter((d) => d.status === 'confirmed').length,
    checklistTotal: result.deliverables.length,
    includedQuestions: result.questions.filter((q) => q.included).length,
  };
}

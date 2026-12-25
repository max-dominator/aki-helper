import type { SpanOffset } from '../types/brief';

// Deterministic quote verifier: checks that every attributed quote exists in sourceText.
export function verifyQuoteSpan(
  sourceText: string,
  candidateQuote: string | null | undefined,
  preferredStart?: number
): SpanOffset | null {
  if (!sourceText || !candidateQuote) return null;

  const cleaned = candidateQuote.trim().replace(/^[“"'`]+|[”"'`]+$/g, '').trim();
  if (cleaned.length < 2) return null;

  // Tier 1: Exact substring match (preferring hint position when provided)
  if (
    typeof preferredStart === 'number' &&
    preferredStart >= 0 &&
    sourceText.slice(preferredStart, preferredStart + cleaned.length) === cleaned
  ) {
    return {
      start: preferredStart,
      end: preferredStart + cleaned.length,
      matchType: 'exact',
      matchedText: sourceText.slice(preferredStart, preferredStart + cleaned.length),
    };
  }

  const exactIdx = sourceText.indexOf(cleaned);
  if (exactIdx !== -1) {
    return {
      start: exactIdx,
      end: exactIdx + cleaned.length,
      matchType: 'exact',
      matchedText: sourceText.slice(exactIdx, exactIdx + cleaned.length),
    };
  }

  // Tier 2: Case-insensitive match
  const lowerSrc = sourceText.toLowerCase();
  const lowerQuote = cleaned.toLowerCase();
  const ciIdx = lowerSrc.indexOf(lowerQuote);
  if (ciIdx !== -1) {
    return {
      start: ciIdx,
      end: ciIdx + cleaned.length,
      matchType: 'case-insensitive',
      matchedText: sourceText.slice(ciIdx, ciIdx + cleaned.length),
    };
  }

  // Tier 3: Whitespace-normalized match mapped back to original char offsets
  const normChars: string[] = [];
  const origIndices: number[] = [];
  let inWhitespace = false;

  for (let i = 0; i < sourceText.length; i++) {
    const ch = sourceText[i];
    if (/\s/.test(ch)) {
      if (!inWhitespace && normChars.length > 0) {
        normChars.push(' ');
        origIndices.push(i);
        inWhitespace = true;
      }
    } else {
      normChars.push(ch.toLowerCase());
      origIndices.push(i);
      inWhitespace = false;
    }
  }

  const normalizedSource = normChars.join('').trimEnd();
  const normalizedQuote = lowerQuote.replace(/\s+/g, ' ').trim();
  const normIdx = normalizedSource.indexOf(normalizedQuote);

  if (normIdx !== -1) {
    const start = origIndices[normIdx];
    const lastCharMapIdx = Math.min(
      origIndices.length - 1,
      normIdx + normalizedQuote.length - 1
    );
    const end = origIndices[lastCharMapIdx] + 1;
    if (start !== undefined && end > start) {
      return {
        start,
        end,
        matchType: 'normalized',
        matchedText: sourceText.slice(start, end),
      };
    }
  }

  // Failed all deterministic checks — quote cannot be proven in source text
  return null;
}

/** Formats a character range as a compact coordinate label. */
export function formatSpanCoord(span: SpanOffset | null): string {
  if (!span) return 'NO SPAN';
  return `CHAR ${span.start}..${span.end}`;
}

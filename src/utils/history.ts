import type { AnalysisResult, SavedBriefEntry } from '../types/brief';
import { computeMetrics } from '../engine/analyzer';

const HISTORY_KEY = 'aki_helper_history_v1';
const MAX_ENTRIES = 25;

export function loadHistory(): SavedBriefEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedBriefEntry[]) : [];
  } catch {
    return [];
  }
}

export function deriveBriefTitle(result: AnalysisResult): string {
  const fromField = result.fields.projectTitle.value?.trim();
  if (fromField && fromField.length >= 3) {
    return fromField.length > 52 ? `${fromField.slice(0, 51)}…` : fromField;
  }
  const firstLine = result.sourceText.trim().split(/\n+/)[0] ?? 'Untitled request';
  return firstLine.length > 52 ? `${firstLine.slice(0, 51)}…` : firstLine;
}

export function upsertHistory(result: AnalysisResult): SavedBriefEntry[] {
  const existing = loadHistory();
  const metrics = computeMetrics(result);
  const entry: SavedBriefEntry = {
    id: result.id,
    title: deriveBriefTitle(result),
    clarityScore: metrics.clarityScore,
    engineUsed: result.engineUsed,
    updatedAt: new Date().toISOString(),
    result,
  };

  const next = [entry, ...existing.filter((e) => e.id !== result.id)].slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function removeFromHistory(id: string): SavedBriefEntry[] {
  const next = loadHistory().filter((e) => e.id !== id);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

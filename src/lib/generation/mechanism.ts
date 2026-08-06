import { WordTiming } from "../types";

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function windowFromWordRange(
  words: WordTiming[],
  startIdx: number,
  endIdx: number
): { startSeconds: number; endSeconds: number } | null {
  if (startIdx < 0 || endIdx < 0 || startIdx >= words.length || endIdx >= words.length) {
    return null;
  }
  const start = words[startIdx];
  const end = words[endIdx];
  const startSeconds = start.startSeconds;
  const endSeconds = end.startSeconds + end.durationSeconds;
  if (endSeconds <= startSeconds) return null;
  return { startSeconds, endSeconds };
}

// Finds the starting index of `tokens` as a contiguous run within `haystack`
// (searching from `from` onward). Returns -1 if no match.
function findSubsequence(haystack: string[], tokens: string[], from = 0): number {
  if (tokens.length === 0) return -1;
  outer: for (let i = from; i <= haystack.length - tokens.length; i++) {
    for (let j = 0; j < tokens.length; j++) {
      if (haystack[i + j] !== tokens[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/**
 * Finds when `sentence` (a substring the model claims appears in `narration`)
 * is actually spoken, using the per-word TTS timings. Local 8B-class models
 * don't reliably quote verbatim, so this never throws — it just returns null
 * on any ambiguity, and the caller falls back to an all-stock-footage render.
 */
export function locateSentenceWindow(
  narration: string,
  sentence: string,
  words: WordTiming[]
): { startSeconds: number; endSeconds: number } | null {
  if (!narration.trim() || !sentence.trim() || words.length === 0) return null;

  // Concatenate every word's normalized form with no separator, tracking
  // which word each resulting character came from — this mirrors how
  // `sentence` normalizes (spaces/punctuation stripped too), so a verbatim
  // quote becomes a plain substring search.
  let stream = "";
  const charToWordIndex: number[] = [];
  words.forEach((w, i) => {
    const norm = normalize(w.word);
    for (let c = 0; c < norm.length; c++) charToWordIndex.push(i);
    stream += norm;
  });

  const target = normalize(sentence);
  if (target && stream.includes(target)) {
    const idx = stream.indexOf(target);
    const startWordIdx = charToWordIndex[idx];
    const endCharIdx = Math.min(idx + target.length - 1, charToWordIndex.length - 1);
    const endWordIdx = charToWordIndex[endCharIdx];
    const window = windowFromWordRange(words, startWordIdx, endWordIdx);
    if (window) return window;
  }

  // Fallback: the model paraphrased instead of quoting verbatim. Anchor on
  // just the sentence's first ~4 and last ~4 words independently — if both
  // (or even one) resolve, that's still a usable window.
  const targetWords = sentence
    .split(/\s+/)
    .map(normalize)
    .filter(Boolean);
  if (targetWords.length === 0) return null;

  const headTokens = targetWords.slice(0, Math.min(4, targetWords.length));
  const tailTokens = targetWords.slice(Math.max(0, targetWords.length - 4));
  const wordNorms = words.map((w) => normalize(w.word));

  const headIdx = findSubsequence(wordNorms, headTokens);
  const tailIdx = findSubsequence(wordNorms, tailTokens, headIdx >= 0 ? headIdx : 0);

  if (headIdx === -1 && tailIdx === -1) return null;

  const startWordIdx = headIdx !== -1 ? headIdx : tailIdx;
  const endWordIdx = tailIdx !== -1 ? tailIdx + tailTokens.length - 1 : headIdx + headTokens.length - 1;
  if (endWordIdx < startWordIdx) return null;

  return windowFromWordRange(words, startWordIdx, Math.min(endWordIdx, words.length - 1));
}

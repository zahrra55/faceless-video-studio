import { DiagramType, MechanismBeat, ScriptResult } from "../types";

const DIAGRAM_TYPES: DiagramType[] = ["flow", "orbit", "layers", "none"];

// Shared by both AI flows (auto-generated + Gemini import) since both ask
// Ollama for the same mechanismBeat shape. Never throws — an unusable or
// missing beat just becomes {diagramType: "none"}, which is today's
// all-stock-footage behavior, not a failure.
function parseMechanismBeat(raw: unknown): MechanismBeat {
  const none: MechanismBeat = { sentence: "", diagramType: "none", labels: [] };
  if (!raw || typeof raw !== "object") return none;
  const obj = raw as Record<string, unknown>;

  const sentence = typeof obj.sentence === "string" ? obj.sentence.trim() : "";
  const diagramType = DIAGRAM_TYPES.includes(obj.diagramType as DiagramType)
    ? (obj.diagramType as DiagramType)
    : "none";
  const labels = Array.isArray(obj.labels)
    ? obj.labels.filter((l): l is string => typeof l === "string" && l.trim().length > 0).slice(0, 3)
    : [];

  if (!sentence || diagramType === "none") return none;
  return { sentence, diagramType, labels };
}

const MECHANISM_BEAT_PROMPT_BLOCK = `Also identify the "mechanism beat": the exact sentence (copied verbatim, word for word, from the narration you just wrote) that states the core mechanism/reason — the single sentence a viewer would point to as "this is the actual explanation". Classify it into a simple diagram archetype so a plain animated label diagram can illustrate it:
- "flow": something moves/transfers from one place/state to another (fuel through channels, energy transfer, light escaping/trapped) — give 2 short labels (start, end).
- "orbit": something circles/spins around a central object (satellite, ring particle, gyroscope, planet) — give 2 short labels (center, orbiting thing).
- "layers": stacked/nested materials or shields (suit layers, heat shield layers) — give 2-3 short labels (one per layer, outer to inner or vice versa).
- "none": the mechanism doesn't fit any of the above cleanly — omit labels, this is a safe default, do not force a bad fit.

Add to the JSON: "mechanismBeat": {"sentence": "...", "diagramType": "flow"|"orbit"|"layers"|"none", "labels": ["...", "..."]}`;

export interface OllamaConfig {
  host: string;
  model: string;
}

async function callOllama(
  config: OllamaConfig,
  prompt: string,
  temperature: number
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${config.host}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        prompt,
        stream: false,
        format: "json",
        options: { temperature },
      }),
    });
  } catch {
    throw new Error(
      `Could not reach Ollama at ${config.host}. Make sure "ollama serve" / the Ollama app is running.`
    );
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Ollama request failed (${res.status}): ${text || res.statusText}. Is the model "${config.model}" pulled?`
    );
  }

  const data = (await res.json()) as { response: string };
  return data.response;
}

/**
 * Generates a batch of distinct, specific facts for a topic in a single call.
 * Asking for a diverse LIST up front is a much easier task for a small local
 * model than asking it to remember and avoid a growing list across many
 * separate later calls — that's what caused near-duplicate scripts before.
 */
export async function generateFactRoster(
  topic: string,
  config: OllamaConfig,
  count: number
): Promise<string[]> {
  const prompt = `List ${count} distinct, specific "why" or "how" curiosity questions about: ${topic}

Write these in the style of viral science-explainer video titles, e.g. "Why are spacesuits white and orange?", "How do satellites stay in orbit without falling?", "Why do rockets have stripes painted on them?". Each question must be about a clearly DIFFERENT specific object, mechanism, or phenomenon — not a minor variation of another question — and must have a real, specific, factual answer (a mechanism or reason), not just a scale/size comparison. Each question is a single sentence, 8-15 words.

Respond with ONLY a JSON object, no markdown fences, no commentary:
{"facts": ["question 1", "question 2", "..."]}`;

  const response = await callOllama(config, prompt, 1.0);
  let parsed: { facts?: unknown };
  try {
    parsed = JSON.parse(response);
  } catch {
    throw new Error("Ollama returned a response that wasn't valid JSON while generating the fact list.");
  }

  const facts = Array.isArray(parsed.facts)
    ? parsed.facts.filter((f): f is string => typeof f === "string" && f.trim().length > 0)
    : [];

  if (facts.length === 0) {
    throw new Error("Ollama did not return any facts for this topic.");
  }

  return facts;
}

// Shared rules for how sceneKeywords must be phrased, reused by both the
// auto-generated explainer flow and the custom (user-supplied) video flow.
// These are the product of many rounds of hitting the same recurring
// mismatches (costumed actors, ordinary Earth stock, human eye/face close-ups)
// against Pexels' free library and tightening the rules each time.
const KEYWORD_RULES = `The sceneKeywords are used as literal search queries against a general stock-video
library (Pexels) — they must be UNAMBIGUOUS multi-word space/astronomy phrases that
cannot also match ordinary non-space footage. Every keyword must include an explicit
space/astronomy qualifier word (space, planet, galaxy, cosmic, nebula, orbit, star,
astronomy, universe, night sky, etc), OR name the specific real-world object involved
(spacesuit, rocket, satellite, telescope, space station, etc.) paired with a
space-context word — "astronaut spacesuit space" and "rocket launch pad space" instead
of generic terms like "suit" or "launch" alone, which will return ordinary non-space
stock footage.
Examples of GOOD keywords: "planet earth from space", "galaxy stars night sky",
"nebula colorful space", "aurora borealis night sky", "milky way night sky",
"astronaut spacewalk", "rocket launch space", "solar system planets", "meteor
shower night sky", "telescope night sky", "saturn rings space". Examples of BAD
keywords (never use bare ambiguous words like these, they return unrelated
footage of trains/offices/toys): "station", "orbit", "globe", "ring", "wave",
"storm", "hole", "spot", "attractor", "collision". Provide 6-8 keywords, each
2-4 words, every one independently unambiguous.

CRITICAL: never use "astronaut" or "spacesuit" keywords unless the subject is
specifically a mission humans have actually flown (ISS, spacewalks, the Moon
landings). Default to NO astronaut/spacesuit keywords at all — most space
subjects (rovers, probes, satellites, planets, stars, physics) involve no
humans whatsoever, and "astronaut" searches for anything else (Mars, solar
panels, telescopes, black holes, etc.) can only return an actor in a costume,
never real footage, since no human has been there. For hardware/technology
subjects, film the machine itself instead: "mars rover NASA", "satellite dish
space", "telescope observatory night", "solar panel spacecraft".

Never use keywords about reflections, prisms, or close-ups of eyes/visors/
helmets (e.g. avoid "reflection in visor", "prism light space", "helmet
close-up") — these return human face close-ups, not space imagery.

Never use keywords that could return footage of real people, children, toys, costumes, or pretend-play
(e.g. avoid "kid astronaut", "child playing", "toy rocket") — only real astronomical
imagery or space-only scenes. Also never use keywords about human wonder/reaction/
emotion (e.g. avoid "gazing at stars", "person amazed", "staring at the universe",
"eye reflecting galaxy", "dreaming of space") — these return close-up human face/eye
stock footage, not space imagery. Only describe the celestial object/phenomenon
itself. Cuts will happen roughly every 2 seconds, so more distinct keywords are
better than fewer.`;

function buildScriptPrompt(question: string, style: string): string {
  return `You are turning ONE specific curiosity question into a script for a viral vertical short-form explainer video (YouTube Shorts / TikTok style) — think "Why Spacesuits Are White & Orange (EXPLAINED)" style channels.

Question to answer: ${question}
Tone/style: ${style}

LENGTH IS CRITICAL: the narration MUST be at least 90 words and no more than 120 words. Videos under ~25 seconds spoken (under ~85 words) perform badly on this platform — a short, thin narration is a FAILED response. If your first draft is short, expand it using the techniques below rather than repeating yourself.

Follow this exact narrative structure in the narration, as natural flowing spoken prose (do not label the sections):
1. HOOK (first ~3 seconds, 1 sentence): restate the question itself in a punchy, intriguing way — never start with "Did you know". Make the viewer need the answer.
2. BODY (this is most of the word count — at least 4-5 sentences): give the REAL, SPECIFIC reason or mechanism that answers the question — an actual explanation, not just a scale comparison. Expand with a concrete detail, a second supporting fact, and what it would look/feel like in practice. Stay focused on answering this one question — add depth, not new unrelated facts.
3. CTA (1 sentence): end with a short question that invites comments (e.g. asking which detail surprised them, or to share their reaction).

Title style: short and punchy, ideally phrased as or teasing the question itself, optionally with one fitting emoji — matching viral science-explainer title conventions (e.g. "Why Spacesuits Are White & Orange 😯 (EXPLAINED)").

${MECHANISM_BEAT_PROMPT_BLOCK}

Respond with ONLY a JSON object, no markdown fences, no commentary, matching exactly this shape:
{"title": "short punchy title in the explainer style above", "narration": "the full spoken narration as plain text, no stage directions, no section labels", "sceneKeywords": ["keyword1", "keyword2", "..."], "mechanismBeat": {"sentence": "...", "diagramType": "flow"|"orbit"|"layers"|"none", "labels": ["...", "..."]}}

${KEYWORD_RULES}`;
}

const MIN_NARRATION_WORDS = 70;

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function parseScriptResponse(response: string, fact: string): ScriptResult {
  let parsed: Partial<ScriptResult>;
  try {
    parsed = JSON.parse(response);
  } catch {
    throw new Error("Ollama returned a response that wasn't valid JSON.");
  }

  if (!parsed.narration || !parsed.title) {
    throw new Error("Ollama response was missing required script fields (title/narration).");
  }

  return {
    title: parsed.title,
    narration: parsed.narration,
    sceneKeywords:
      Array.isArray(parsed.sceneKeywords) && parsed.sceneKeywords.length > 0
        ? parsed.sceneKeywords.filter((k): k is string => typeof k === "string")
        : [fact],
    mechanismBeat: parseMechanismBeat((parsed as { mechanismBeat?: unknown }).mechanismBeat),
  };
}

export async function generateScript(
  fact: string,
  style: string,
  config: OllamaConfig
): Promise<ScriptResult> {
  const response = await callOllama(config, buildScriptPrompt(fact, style), 0.8);
  const script = parseScriptResponse(response, fact);

  if (wordCount(script.narration) >= MIN_NARRATION_WORDS) {
    return script;
  }

  // Small local models sometimes ignore the length instruction outright.
  // One targeted follow-up asking to expand the existing draft is more
  // reliable than hoping a from-scratch retry does better.
  const expandPrompt = `This narration for a short-form video is too short (under ${MIN_NARRATION_WORDS} words spoken, which plays badly on the platform):

"${script.narration}"

Rewrite it to be at least ${MIN_NARRATION_WORDS} words (aim for 90-120), keeping the exact same fact, hook, and closing question — expand the middle with a vivid size/scale comparison, a second concrete number, and what it would be like to witness it firsthand. Do not shorten or drop the hook/CTA.

${MECHANISM_BEAT_PROMPT_BLOCK}

Respond with ONLY a JSON object, no markdown fences, no commentary, matching exactly this shape:
{"title": "short punchy title", "narration": "the expanded spoken narration as plain text", "sceneKeywords": ["keyword1", "keyword2", "..."], "mechanismBeat": {"sentence": "...", "diagramType": "flow"|"orbit"|"layers"|"none", "labels": ["...", "..."]}}`;

  try {
    const expandedResponse = await callOllama(config, expandPrompt, 0.8);
    const expanded = parseScriptResponse(expandedResponse, fact);
    if (wordCount(expanded.narration) > wordCount(script.narration)) {
      return expanded;
    }
  } catch {
    // fall through to the original script rather than failing the whole job
  }

  return script;
}

/**
 * For custom (user-scripted) videos: the user supplies the narration
 * verbatim, so this only derives stock-footage search keywords from their
 * plain-English description of the visuals they want — reusing the same
 * hard-won keyword rules as the auto-generated flow.
 */
export async function generateKeywordsFromDescription(
  description: string,
  config: OllamaConfig
): Promise<string[]> {
  const prompt = `A user wants background stock footage for a vertical short-form video. They described what they want to see as:

"${description}"

Turn this into 6-8 literal stock-video search keywords that will find matching footage.

Respond with ONLY a JSON object, no markdown fences, no commentary:
{"sceneKeywords": ["keyword1", "keyword2", "..."]}

${KEYWORD_RULES}`;

  const response = await callOllama(config, prompt, 0.7);
  let parsed: { sceneKeywords?: unknown };
  try {
    parsed = JSON.parse(response);
  } catch {
    throw new Error("Ollama returned a response that wasn't valid JSON while deriving scene keywords.");
  }

  const keywords = Array.isArray(parsed.sceneKeywords)
    ? parsed.sceneKeywords.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
    : [];

  if (keywords.length === 0) {
    throw new Error("Ollama did not return any scene keywords for this description.");
  }

  return keywords;
}

export interface ParsedImport {
  title: string;
  script: string;
  sceneDescription: string;
  mechanismBeat?: MechanismBeat;
}

/**
 * For pasting output from an external tool (e.g. a Gemini/Opal brainstorming
 * app) — the pasted blob might be a bare hook, a full script, a scenario
 * description, or some mix of all three in no fixed format. One Ollama call
 * extracts/completes whatever is missing rather than requiring the user (or
 * whatever fed this text in) to follow a strict template.
 */
export async function parseGeminiOutput(
  rawText: string,
  config: OllamaConfig
): Promise<ParsedImport> {
  const prompt = `The following is raw output from an external AI brainstorming tool describing a short-form video idea. It may already contain a hook, a title, a full narration/script, and/or a description of the visuals/scenario — in no fixed format.

Extract or derive:
- title: short and punchy, ideally phrased as or teasing the video's central question, optionally with one fitting emoji — matching viral science-explainer title conventions (e.g. "Why Spacesuits Are White & Orange 😯 (EXPLAINED)"). Derive one from the hook/script if the source doesn't give one outright.
- script: the full spoken narration. If the source already contains a complete narration, use it WORD FOR WORD, do not rewrite it. If the source is only a hook/idea without a full narration, expand it into a complete 90-120 word narration following a hook -> specific real detail -> closing question structure, staying true to the source's idea.
- sceneDescription: a plain-English description of the background visuals/scenario, drawn from anything the source says about visuals/scenario (or inferred from the script's subject if the source doesn't mention visuals at all).

Raw source text:
"""
${rawText}
"""

${MECHANISM_BEAT_PROMPT_BLOCK}

Respond with ONLY a JSON object, no markdown fences, no commentary:
{"title": "...", "script": "...", "sceneDescription": "...", "mechanismBeat": {"sentence": "...", "diagramType": "flow"|"orbit"|"layers"|"none", "labels": ["...", "..."]}}`;

  const response = await callOllama(config, prompt, 0.5);
  const parsed = parseImportResponse(response);

  if (wordCount(parsed.script) >= MIN_NARRATION_WORDS) {
    return parsed;
  }

  // Same failure mode as the auto-flow: a short hook+mechanism blob reads as
  // grammatically "complete" so the model uses it verbatim instead of
  // expanding it. One targeted follow-up is more reliable than a stronger
  // instruction in the original prompt.
  const expandPrompt = `This narration for a short-form video is too short (under ${MIN_NARRATION_WORDS} words spoken, which plays badly on the platform):

"${parsed.script}"

Rewrite it to be at least ${MIN_NARRATION_WORDS} words (aim for 90-120), keeping the exact same idea, hook, and mechanism — expand the middle with a concrete supporting detail and what it would look/feel like in practice. Do not drop the hook or add an unrelated new fact.

${MECHANISM_BEAT_PROMPT_BLOCK}

Respond with ONLY a JSON object, no markdown fences, no commentary:
{"title": "${parsed.title.replace(/"/g, '\\"')}", "script": "the expanded spoken narration as plain text", "sceneDescription": "${parsed.sceneDescription.replace(/"/g, '\\"')}", "mechanismBeat": {"sentence": "...", "diagramType": "flow"|"orbit"|"layers"|"none", "labels": ["...", "..."]}}`;

  try {
    const expandedResponse = await callOllama(config, expandPrompt, 0.7);
    const expanded = parseImportResponse(expandedResponse);
    if (wordCount(expanded.script) > wordCount(parsed.script)) {
      return expanded;
    }
  } catch {
    // fall through to the original parsed result rather than failing the whole job
  }

  return parsed;
}

function parseImportResponse(response: string): ParsedImport {
  let parsed: Partial<ParsedImport>;
  try {
    parsed = JSON.parse(response);
  } catch {
    throw new Error("Ollama returned a response that wasn't valid JSON while parsing the imported text.");
  }

  if (!parsed.script || !parsed.title) {
    throw new Error("Could not extract a title/script from the pasted text.");
  }

  return {
    title: parsed.title,
    script: parsed.script,
    sceneDescription: parsed.sceneDescription || parsed.script,
    mechanismBeat: parseMechanismBeat((parsed as { mechanismBeat?: unknown }).mechanismBeat),
  };
}

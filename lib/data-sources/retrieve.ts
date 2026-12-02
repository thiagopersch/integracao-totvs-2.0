export interface KnowledgePage {
  sourceTitle: string;
  category: string;
  url: string;
  title: string;
  content: string;
}

export interface KnowledgeSnippet {
  sourceTitle: string;
  category: string;
  url: string;
  pageTitle: string;
  text: string;
  score: number;
}

export const DEFAULT_BUDGET_CHARS = 12_000;
export const DEFAULT_MAX_SNIPPETS = 8;
const CHUNK_CHARS = 1500;

const STOPWORDS = new Set(
  "para como com sem por uma uns umas dos das nos nas que qual quais quando onde mais menos isso esta este essa esse aqui ser foi sao tem ter fazer the and for with from this that are not"
    .split(" ")
);

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Lowercase, accent-free terms (3+ chars, no stopwords). Identifiers like `FLAN_ID` also yield their parts. */
export function tokenize(text: string): string[] {
  const terms = new Set<string>();
  for (const raw of normalize(text).split(/[^a-z0-9_]+/)) {
    if (raw.length < 3 || STOPWORDS.has(raw)) continue;
    terms.add(raw);
    if (raw.includes("_")) {
      for (const part of raw.split("_")) if (part.length >= 3 && !STOPWORDS.has(part)) terms.add(part);
    }
  }
  return [...terms];
}

/** Splits at paragraph boundaries into chunks of about `size` characters; a huge paragraph is cut hard. */
export function chunkText(content: string, size: number = CHUNK_CHARS): string[] {
  const chunks: string[] = [];
  let current = "";
  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };
  for (const paragraph of content.split(/\n{2,}/)) {
    if (paragraph.length > size) {
      flush();
      for (let i = 0; i < paragraph.length; i += size) chunks.push(paragraph.slice(i, i + size).trim());
      continue;
    }
    if (current.length + paragraph.length + 2 > size) flush();
    current += (current ? "\n\n" : "") + paragraph;
  }
  flush();
  return chunks.filter(Boolean);
}

/**
 * Picks the documentation chunks that best match `query` (term overlap weighted by rarity, with a
 * bonus when the term is in the page title) until the character budget is used.
 */
export function retrieveSnippets(
  pages: KnowledgePage[],
  query: string,
  options: { budget?: number; maxSnippets?: number } = {}
): KnowledgeSnippet[] {
  const budget = options.budget ?? DEFAULT_BUDGET_CHARS;
  const maxSnippets = options.maxSnippets ?? DEFAULT_MAX_SNIPPETS;
  const terms = tokenize(query);
  if (terms.length === 0 || pages.length === 0) return [];

  const chunks = pages.flatMap((page) =>
    chunkText(page.content).map((text) => ({ page, text, tokens: new Set(tokenize(text)), titleTokens: new Set(tokenize(page.title)) }))
  );
  if (chunks.length === 0) return [];

  const documentFrequency = new Map<string, number>();
  for (const term of terms) {
    documentFrequency.set(term, chunks.reduce((n, c) => n + (c.tokens.has(term) ? 1 : 0), 0));
  }

  const scored: KnowledgeSnippet[] = [];
  for (const chunk of chunks) {
    let score = 0;
    for (const term of terms) {
      const idf = Math.log(1 + chunks.length / (1 + (documentFrequency.get(term) ?? 0)));
      if (chunk.tokens.has(term)) score += idf;
      if (chunk.titleTokens.has(term)) score += idf * 0.5;
    }
    if (score > 0) {
      scored.push({
        sourceTitle: chunk.page.sourceTitle,
        category: chunk.page.category,
        url: chunk.page.url,
        pageTitle: chunk.page.title,
        text: chunk.text,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const picked: KnowledgeSnippet[] = [];
  let used = 0;
  for (const snippet of scored) {
    if (picked.length >= maxSnippets) break;
    if (used + snippet.text.length > budget) continue;
    picked.push(snippet);
    used += snippet.text.length;
  }
  return picked;
}

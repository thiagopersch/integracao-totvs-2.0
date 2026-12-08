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
  ("para como com sem por uma uns umas dos das nos nas que qual quais quando onde mais menos isso isto esta este essa esse aqui ali " +
    "ser sao foi tem ter fazer faco faz sobre entre tambem muito pode posso preciso quero gostaria saber existe favor me meu minha " +
    "seu sua ele ela eles elas voce nao sim ou ao aos de do da em no na se os as um the and for with from this that are not " +
    "explique explica mostre mostra diga informe liste crie cria gere cadastre cadastra lance lanca")
    .split(" ")
);

/** Two-letter words that carry meaning here (TOTVS modules and products). */
const SHORT_TERMS = new Set(["rm", "ps", "ge", "gc", "bi", "ad", "ws"]);

const CHUNKS_PER_PAGE = 3;
/** Chunks scoring below this fraction of the best one are noise. */
const MIN_RELATIVE_SCORE = 0.3;
const BM25_K1 = 1.2;
const BM25_B = 0.75;
const TITLE_WEIGHT = 0.5;

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Light Portuguese singular ("matriculas" → "matricula", "funcoes" → "funcao"). Identifiers are kept. */
function singular(word: string): string {
  if (word.length < 4 || !word.endsWith("s") || /[0-9_]/.test(word)) return word;
  if (word.endsWith("oes") || word.endsWith("aes")) return `${word.slice(0, -3)}ao`;
  if (word.endsWith("ais")) return `${word.slice(0, -2)}l`;
  if (word.endsWith("eis")) return `${word.slice(0, -3)}el`;
  if (word.endsWith("res") || word.endsWith("zes")) return word.slice(0, -2);
  if (word.endsWith("ns")) return `${word.slice(0, -2)}m`;
  return word.slice(0, -1);
}

/** Every term of the text, repeats included. Identifiers like `FLAN_ID` also yield their parts. */
function words(text: string): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    if ((raw.length < 3 && !SHORT_TERMS.has(raw)) || STOPWORDS.has(raw)) return;
    out.push(singular(raw));
  };
  for (const raw of normalize(text).split(/[^a-z0-9_]+/)) {
    add(raw);
    if (raw.includes("_")) raw.split("_").forEach(add);
  }
  return out;
}

/** Distinct search terms: lowercase, accent-free, singular, no stopwords. */
export function tokenize(text: string): string[] {
  return [...new Set(words(text))];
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
 * Picks the documentation chunks that best match `query` (BM25, plus a bonus when a matched chunk's
 * page title also has the term). Weak matches are dropped, so an unrelated question returns nothing.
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

  const chunks = pages.flatMap((page) => {
    const titleTerms = new Set(tokenize(page.title));
    return chunkText(page.content).map((text) => {
      const all = words(text);
      const counts = new Map<string, number>();
      for (const w of all) counts.set(w, (counts.get(w) ?? 0) + 1);
      return { page, text, counts, length: all.length, titleTerms };
    });
  });
  if (chunks.length === 0) return [];

  const averageLength = chunks.reduce((n, c) => n + c.length, 0) / chunks.length || 1;
  const frequency = new Map(terms.map((t) => [t, chunks.reduce((n, c) => n + (c.counts.has(t) ? 1 : 0), 0)]));
  const idf = (term: string) => {
    const n = frequency.get(term) ?? 0;
    return Math.log(1 + (chunks.length - n + 0.5) / (n + 0.5));
  };

  const scored: KnowledgeSnippet[] = [];
  for (const chunk of chunks) {
    let score = 0;
    for (const term of terms) {
      const tf = chunk.counts.get(term);
      if (!tf) continue;
      score += idf(term) * ((tf * (BM25_K1 + 1)) / (tf + BM25_K1 * (1 - BM25_B + (BM25_B * chunk.length) / averageLength)));
    }
    if (score === 0) continue;
    for (const term of terms) if (chunk.titleTerms.has(term)) score += idf(term) * TITLE_WEIGHT;
    scored.push({
      sourceTitle: chunk.page.sourceTitle,
      category: chunk.page.category,
      url: chunk.page.url,
      pageTitle: chunk.page.title,
      text: chunk.text,
      score,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const floor = (scored[0]?.score ?? 0) * MIN_RELATIVE_SCORE;
  const picked: KnowledgeSnippet[] = [];
  const perPage = new Map<string, number>();
  let used = 0;
  for (const snippet of scored) {
    if (picked.length >= maxSnippets || snippet.score < floor) break;
    const fromPage = perPage.get(snippet.url) ?? 0;
    if (fromPage >= CHUNKS_PER_PAGE || used + snippet.text.length > budget) continue;
    picked.push(snippet);
    perPage.set(snippet.url, fromPage + 1);
    used += snippet.text.length;
  }
  return picked;
}

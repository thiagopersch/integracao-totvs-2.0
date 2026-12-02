import { getKnowledgePages } from "@/queries/data-source-knowledge";
import { retrieveSnippets } from "@/lib/data-sources/retrieve";
import { buildDocumentationBlock, referencedSources, type ReferencedSource } from "@/lib/data-sources/prompt";

export interface DocumentationContext {
  /** `<documentacao_referencia>` block, or "" when nothing relevant was found. */
  block: string;
  sources: ReferencedSource[];
}

const EMPTY: DocumentationContext = { block: "", sources: [] };

/**
 * Documentation excerpts relevant to `queryText`, ready to append to an AI prompt. Never throws:
 * the knowledge base is an enhancement, so a missing table (migration pending) or a read failure
 * must not break the assistant.
 */
export const dataSourceKnowledgeService = {
  async retrieve(organizationId: string, queryText: string): Promise<DocumentationContext> {
    try {
      const pages = await getKnowledgePages(organizationId);
      const snippets = retrieveSnippets(pages, queryText);
      return { block: buildDocumentationBlock(snippets), sources: referencedSources(snippets) };
    } catch (error) {
      console.error("[data-sources] knowledge retrieval failed:", (error as Error).message);
      return EMPTY;
    }
  },
};

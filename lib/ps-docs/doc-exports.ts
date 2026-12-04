import { documentToMarkdown } from "./export-markdown";
import { rb33ToMarkdown } from "./export-rb33-markdown";
import { renderDetalhadoStandaloneHtml, renderDocumentHtml } from "./render-html";
import { renderRb33Fragment, renderRb33StandaloneHtml } from "./render-rb33-html";
import { DEFAULT_DOC_OPTIONS, type DocOptions, type DocumentacaoPS, type StyleConfig } from "./types";

/** One entry point per output, picking the renderer by `opts.modelo`, so the preview, the
 *  downloads and the clipboard copy can never disagree on which model they show. */

export function docPreviewHtml(doc: DocumentacaoPS, style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): string {
  return opts.modelo === "resumido" ? renderRb33Fragment(doc, style, opts) : renderDocumentHtml(doc, style, opts);
}

export function docMarkdown(doc: DocumentacaoPS, opts: DocOptions = DEFAULT_DOC_OPTIONS): string {
  return opts.modelo === "resumido" ? rb33ToMarkdown(doc, opts) : documentToMarkdown(doc, opts);
}

/** The `docx` library is only downloaded when the user actually exports. */
export async function docDocx(docs: DocumentacaoPS[], style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): Promise<Blob> {
  if (opts.modelo === "resumido") {
    const { buildRb33Docx } = await import("./export-rb33-docx");
    return buildRb33Docx(docs, style, opts);
  }
  const { buildDocx } = await import("./export-docx");
  return buildDocx(docs, style, opts);
}

/** Standalone `.html` page (index, editable notes, print), in the RB-33 look for both models. */
export function docStandaloneHtml(docs: DocumentacaoPS[], style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS, pageTitle?: string): string {
  const render = opts.modelo === "resumido" ? renderRb33StandaloneHtml : renderDetalhadoStandaloneHtml;
  return render(docs, style, opts, pageTitle);
}

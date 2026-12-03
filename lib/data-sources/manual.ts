import { extractPage } from "@/lib/data-sources/extract";
import { MANUAL_FILE_EXTENSIONS, MAX_MANUAL_BYTES, MAX_MANUAL_FILES } from "@/lib/data-sources/manual-limits";

// Content the user provides by hand, for sites that refuse automated downloads.

export interface ManualFile {
  name: string;
  content: string;
  size: number;
}

export interface DocPage {
  url: string;
  title: string;
  text: string;
}

/** Page URL for manual content: the source link itself, or `link#file-name` for an uploaded file. */
export function manualPageUrl(link: string, fileName?: string): string {
  return fileName ? `${link.split("#")[0]}#${encodeURIComponent(fileName)}` : link;
}

/** Moves a manual page to the source's new link, keeping which file it came from. */
export function rebaseManualUrl(pageUrl: string, oldLink: string, newLink: string): string {
  if (pageUrl === oldLink) return newLink;
  const hash = pageUrl.indexOf("#");
  return hash === -1 ? newLink : `${newLink.split("#")[0]}${pageUrl.slice(hash)}`;
}

/** Pasted text and/or uploaded files → pages. Returns [] when nothing was provided. */
export function buildManualPages({ link, title, text, files }: { link: string; title: string; text: string; files: ManualFile[] }): DocPage[] {
  if (files.length > MAX_MANUAL_FILES) throw new Error(`Envie no máximo ${MAX_MANUAL_FILES} arquivos`);
  const totalBytes = files.reduce((sum, f) => sum + f.size, new TextEncoder().encode(text).length);
  if (totalBytes > MAX_MANUAL_BYTES) throw new Error("O conteúdo passa do limite de 4 MB");

  const pages: DocPage[] = [];
  const pasted = text.replace(/\r/g, "").trim();
  if (pasted) pages.push({ url: manualPageUrl(link), title, text: pasted });

  const used = new Set<string>();
  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (!MANUAL_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      throw new Error(`“${file.name}”: envie apenas arquivos HTML (.html, .htm) ou texto (.txt)`);
    }

    // Two files with the same name must not collide on the (source, url) unique key.
    let name = file.name;
    for (let n = 2; used.has(name); n++) name = `${n}-${file.name}`;
    used.add(name);

    const url = manualPageUrl(link, name);
    const extracted = lower.endsWith(".txt") ? { title: file.name, text: file.content.trim() } : extractPage(file.content, url);
    if (!extracted.text) throw new Error(`“${file.name}”: não há texto no arquivo`);
    pages.push({ url, title: extracted.title === url ? file.name : extracted.title, text: extracted.text });
  }
  return pages;
}

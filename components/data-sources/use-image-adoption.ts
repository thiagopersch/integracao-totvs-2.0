"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { imageIdFromSrc } from "@/lib/data-sources/document";
import { uploadDocumentImage } from "@/lib/data-sources/upload-document-image";
import { toast } from "@/lib/toast";

/**
 * Every image that isn't yet an upload of this source (attached, pasted, dropped, pasted from Word
 * or imported) is uploaded and swapped for its private address; one that can't be read is removed.
 */
export function useImageAdoption(editor: Editor | null, dataSourceId: string) {
  const running = useRef(new Set<string>());
  const [uploading, setUploading] = useState(0);

  /** Swaps (or removes, with `next` null) every image node still pointing at `src`. */
  const replace = useCallback(
    (src: string, next: string | null) => {
      if (!editor || editor.isDestroyed) return;
      const { tr } = editor.state;
      const found: { pos: number; size: number; attrs: Record<string, unknown> }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "image" && node.attrs.src === src) found.push({ pos, size: node.nodeSize, attrs: node.attrs });
      });
      // Back to front, so earlier positions stay valid.
      for (const { pos, size, attrs } of found.reverse()) {
        if (next) tr.setNodeMarkup(pos, undefined, { ...attrs, src: next });
        else tr.delete(pos, pos + size);
      }
      if (found.length) editor.view.dispatch(tr);
    },
    [editor],
  );

  const scan = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    const foreign: string[] = [];
    editor.state.doc.descendants((node) => {
      const src = node.attrs.src as string;
      if (node.type.name === "image" && !imageIdFromSrc(src, dataSourceId) && !running.current.has(src)) foreign.push(src);
    });
    for (const src of new Set(foreign)) {
      running.current.add(src);
      setUploading((n) => n + 1);
      void fetch(src)
        .then((response) => {
          if (!response.ok) throw new Error("Não foi possível ler a imagem");
          return response.blob();
        })
        .then((blob) => uploadDocumentImage(dataSourceId, blob))
        .then((url) => replace(src, url))
        .catch((error: Error) => {
          toast.error(`Imagem não anexada: ${error.message || "cole o arquivo da imagem separadamente"}`);
          replace(src, null);
        })
        .finally(() => {
          running.current.delete(src);
          setUploading((n) => n - 1);
        });
    }
  }, [editor, dataSourceId, replace]);

  useEffect(() => {
    if (!editor) return;
    editor.on("update", scan);
    return () => {
      editor.off("update", scan);
    };
  }, [editor, scan]);

  return uploading;
}

export const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo"));
    reader.readAsDataURL(blob);
  });

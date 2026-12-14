"use client";

import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "./document";

const MAX_DIMENSION = 2000;
const COMPRESS_ABOVE_BYTES = 1024 * 1024;

/** Big screenshots are scaled down and re-encoded before the upload (the server refuses over 4MB). */
async function shrink(blob: Blob): Promise<Blob> {
  // A canvas would freeze an animated GIF.
  if (blob.type === "image/gif") return blob;
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) return blob;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && blob.size <= COMPRESS_ABOVE_BYTES && IMAGE_TYPES.includes(blob.type)) return blob;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encoded = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
  return encoded ?? blob;
}

/** Sends one image of a document source and returns the address to place in the document. */
export async function uploadDocumentImage(dataSourceId: string, blob: Blob): Promise<string> {
  const image = await shrink(blob);
  if (image.size > MAX_IMAGE_BYTES) throw new Error("Imagem maior que 4MB");
  const form = new FormData();
  form.append("file", image, "imagem");
  const response = await fetch(`/api/data-sources/${dataSourceId}/images`, { method: "POST", body: form });
  const result = (await response.json().catch(() => null)) as { src?: string; error?: string } | null;
  if (!response.ok || !result?.src) throw new Error(result?.error || "Erro ao enviar a imagem");
  return result.src;
}

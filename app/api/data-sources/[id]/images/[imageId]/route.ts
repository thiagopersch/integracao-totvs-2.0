import { NextResponse } from "next/server";
import { authorizeRoute } from "@/lib/api-auth";
import { dataSourceDocumentService } from "@/services/data-source-document.service";

/** Private image of a document source: only for signed-in users of its organization. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  const { ctx, denied } = await authorizeRoute("data_sources", "read");
  if (denied) return denied;

  const { id, imageId } = await params;
  const image = await dataSourceDocumentService.getImage(ctx.organizationId, id, imageId);
  if (!image) return NextResponse.json({ error: "Imagem não encontrada" }, { status: 404 });

  return new NextResponse(new Uint8Array(image.data), {
    // The id names one exact content, so the user's own browser may keep it.
    headers: { "Content-Type": image.mimeType, "Cache-Control": "private, max-age=86400, immutable" },
  });
}

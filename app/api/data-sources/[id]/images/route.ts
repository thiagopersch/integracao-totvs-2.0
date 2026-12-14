import { NextResponse } from "next/server";
import { authorizeRoute } from "@/lib/api-auth";
import { rateLimit } from "@/lib/rate-limiter";
import { dataSourceDocumentService } from "@/services/data-source-document.service";

/** Attaches one image to a document source. An imported Word file sends many in a row. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, denied } = await authorizeRoute("data_sources", "update");
  if (denied) return denied;

  const limit = await rateLimit(`data-source-image:${ctx.userId}`, 60_000, 120);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Muitas imagens em pouco tempo. Aguarde um minuto." }, { status: 429 });
  }

  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Nenhum arquivo enviado" }, { status: 400 });

  const { id } = await params;
  try {
    return NextResponse.json(await dataSourceDocumentService.addImage(ctx.organizationId, id, file));
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}

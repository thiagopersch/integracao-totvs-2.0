import { INTEGRATION_LIMITS } from "@/lib/integration-config";
import { NextRequest, NextResponse } from "next/server";
import { authorizeRoute } from "@/lib/api-auth";
import { revalidateTag } from "next/cache";
import { soapService, type WsName } from "@/services/soap.service";
import { tbcService } from "@/services/tbc.service";
import { soapEndpointService } from "@/services/soap-endpoint.service";
import { logger } from "@/lib/logger";
import { soapWriteProblem } from "@/services/soap-write-guard.service";
import type { SoapMethod } from "@/generated/prisma/client";

export async function POST(request: NextRequest) {
  const { ctx, denied } = await authorizeRoute("soap", "execute");
  if (denied) return denied;
  try {
    const { organizationId, userId, allowedClientIds } = ctx;
    const body = await request.json();
    const { tbcId, endpointTypeId, methodId, xml, context, timeout } = body;

    if (!xml) {
      return NextResponse.json({ error: "xml é obrigatório" }, { status: 400 });
    }
    if (!tbcId) {
      return NextResponse.json(
        { error: "Selecione um TBC — toda requisição ao TOTVS precisa estar vinculada a um TBC cadastrado" },
        { status: 400 }
      );
    }
    if (!endpointTypeId || !methodId) {
      return NextResponse.json(
        { error: "Selecione o tipo de endpoint e o método — ambos cadastrados em /admin/soap-endpoints" },
        { status: 400 }
      );
    }

    // Never trust a client-supplied method/wsName string: always resolve them from what's
    // actually registered (and active) in /admin/soap-endpoints for the given ids.
    const [endpointType, endpointMethod, tbc] = await Promise.all([
      soapEndpointService.getActiveTypeById(endpointTypeId),
      soapEndpointService.getActiveMethodById(methodId),
      tbcService.getCredentialsForRequest(tbcId, organizationId, allowedClientIds),
    ]);
    if (endpointMethod.endpointTypeId !== endpointType.id) {
      return NextResponse.json(
        { error: "O método selecionado não pertence ao tipo de endpoint selecionado" },
        { status: 400 }
      );
    }

    const writeProblem = await soapWriteProblem(ctx.permissions, endpointMethod.method, ctx.organizationId);
    if (writeProblem) return NextResponse.json({ error: writeProblem }, { status: 403 });

    const result = await soapService.execute(
      {
        tbc,
        wsName: endpointType.suffix as WsName,
        method: endpointMethod.method as SoapMethod,
        xml,
        context,
        // Never trust the client's number blindly: non-numbers fall back to the org default and
        // the value is clamped to INTEGRATION_LIMITS inside soapService.dispatch.
        timeout: typeof timeout === "number" && Number.isFinite(timeout) ? Math.min(timeout, INTEGRATION_LIMITS.timeoutMs.max) : undefined,
        endpointType: endpointType.type,
      },
      organizationId,
      userId
    );

    // Stale-while-revalidate: the next dashboard visit gets the cached stats instantly and refreshes
    // them in the background (expire: 0 made every visit after any SOAP call a blocking ~20-query miss).
    revalidateTag("dashboard", "max");
    return NextResponse.json(result);
  } catch (error) {
    // soapService.execute logs the SoapLog row even on failure, so the dashboard's
    // recent-executions box needs invalidating here too, not just on the success path.
    revalidateTag("dashboard", "max");
    logger.error("SOAP execute error", { error: (error as Error).message });
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}

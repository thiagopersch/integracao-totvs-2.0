/**
 * TOTVS RM › APIs TOTVS (web integrations/tpi and integrations/tpc). Stateless tests against the
 * client's portal. The results carry their own `success`, so they travel inside `result`: a failed
 * test is data for the screen, not a failed request.
 */
import { testTpcPayment } from "@/actions/integrations/tpc"
import { testTpiLogin, testTpiPix } from "@/actions/integrations/tpi"
import { rpc, type RpcModule } from "../define"

const GRANT = ["tpi", "execute"] as const
const TPC_GRANT = ["tpc", "execute"] as const

export const totvsApis: RpcModule = {
  "tpi.login": rpc(GRANT, async (_ctx, input: unknown) => ({
    result: await testTpiLogin(input as Parameters<typeof testTpiLogin>[0]),
  })),
  "tpi.pix": rpc(GRANT, async (_ctx, input: unknown) => ({
    result: await testTpiPix(input as Parameters<typeof testTpiPix>[0]),
  })),
  "tpc.consult": rpc(TPC_GRANT, async (_ctx, input: unknown) => ({
    result: await testTpcPayment(input as Parameters<typeof testTpcPayment>[0]),
  })),
}

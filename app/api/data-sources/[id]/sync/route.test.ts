import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ revalidateTag: vi.fn(), sync: vi.fn() }));

vi.mock("next/cache", () => ({
  revalidateTag: mocks.revalidateTag,
  // Same behavior as Next: only Server Actions may call it.
  updateTag: () => {
    throw new Error("updateTag can only be called from within a Server Action");
  },
}));
vi.mock("@/lib/api-auth", () => ({ authorizeRoute: async () => ({ ctx: { organizationId: "o1", userId: "u1" }, denied: null }) }));
vi.mock("@/lib/rate-limiter", () => ({ rateLimit: async () => ({ allowed: true }) }));
vi.mock("@/services/audit.service", () => ({ auditService: { log: vi.fn() } }));
vi.mock("@/services/data-source-sync.service", () => ({ dataSourceSyncService: { sync: mocks.sync } }));

import { POST } from "./route";

const call = () => POST(new Request("http://localhost/api/data-sources/s1/sync", { method: "POST" }), { params: Promise.resolve({ id: "s1" }) });

describe("POST /api/data-sources/[id]/sync", () => {
  beforeEach(() => vi.clearAllMocks());

  it("responde 200 e expira o cache imediatamente", async () => {
    mocks.sync.mockResolvedValue({ success: true, pageCount: 2, warnings: [] });
    const response = await call();
    expect(response.status).toBe(200);
    expect(mocks.revalidateTag).toHaveBeenCalledWith("data-source-knowledge", { expire: 0 });
    expect(mocks.revalidateTag).toHaveBeenCalledWith("dataSource-s1", { expire: 0 });
  });

  it("responde 422 com o motivo quando a sync falha", async () => {
    mocks.sync.mockResolvedValue({ success: false, pageCount: 0, warnings: [], error: "bloqueado" });
    const response = await call();
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: "bloqueado" });
  });
});

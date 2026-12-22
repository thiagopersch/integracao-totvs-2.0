import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn() },
  client: { findMany: vi.fn() },
  userClient: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { restrictRuleClients, ruleClientScopeWhere } from "@/lib/client-scope";

const userWith = (...ids: string[]) => ({ allowedClients: ids.map((clientId) => ({ clientId })) });

beforeEach(() => {
  vi.resetAllMocks();
  db.client.findMany.mockResolvedValue([{ id: "a" }, { id: "b" }]);
});

describe("restrictRuleClients", () => {
  it("cuts an explicit list to what the non-admin has", async () => {
    db.user.findMany.mockResolvedValue([userWith("a")]);
    expect(await restrictRuleClients("org", ["a", "b"], ["u1"])).toEqual(["a"]);
  });

  it("turns 'every client' into the released ones", async () => {
    db.user.findMany.mockResolvedValue([userWith("b")]);
    expect(await restrictRuleClients("org", [], ["u1"])).toEqual(["b"]);
  });

  it("returns an empty list (never 'every client') when nothing is released", async () => {
    db.user.findMany.mockResolvedValue([userWith()]);
    expect(await restrictRuleClients("org", ["a"], ["u1"])).toEqual([]);
  });

  it("needs every non-admin involved to have the client", async () => {
    db.user.findMany.mockResolvedValue([userWith("a", "b"), userWith("b")]);
    expect(await restrictRuleClients("org", [], ["creator", "runner"])).toEqual(["b"]);
  });

  it("does not cut when only admins are involved", async () => {
    db.user.findMany.mockResolvedValue([]);
    expect(await restrictRuleClients("org", ["a"], ["admin"])).toBeNull();
  });
});

describe("ruleClientScopeWhere", () => {
  it("adds nothing for admins", async () => {
    expect(await ruleClientScopeWhere({ organizationId: "org", userId: "u", role: "ADMIN" })).toEqual([]);
  });

  it("hides rules that touch a client the user does not have", async () => {
    db.userClient.findMany.mockResolvedValue([{ clientId: "a" }]);
    db.client.findMany.mockResolvedValue([{ id: "b" }]);
    expect(await ruleClientScopeWhere({ organizationId: "org", userId: "u", role: "USER" })).toEqual([
      { NOT: { clientIds: { hasSome: ["b"] } } },
      { OR: [{ clientIds: { isEmpty: false } }, { createdByUserId: "u" }] },
    ]);
  });
});

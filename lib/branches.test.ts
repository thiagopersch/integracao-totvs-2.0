import { describe, expect, it } from "vitest";
import { branchItems, branchesOfClient, fitsBranch, pruneBranchIds, type BranchOption } from "./branches";

const branch = (id: string, clientId: string, status = true): BranchOption => ({ id, clientId, name: id, color: "#000000", status });
const branches = [branch("f1", "X"), branch("f2", "X", false), branch("g1", "Y")];

describe("fitsBranch", () => {
  it("fits every branch when there is no link for the client", () => {
    expect(fitsBranch([{ branchId: "g1", clientId: "Y" }], "X", "f1")).toBe(true);
    expect(fitsBranch(undefined, "X", "f1")).toBe(true);
  });

  it("only fits the linked branches of the client", () => {
    const links = [{ branchId: "f1", clientId: "X" }];
    expect(fitsBranch(links, "X", "f1")).toBe(true);
    expect(fitsBranch(links, "X", "f2")).toBe(false);
  });

  it("fits when no branch is picked", () => {
    expect(fitsBranch([{ branchId: "f1", clientId: "X" }], "X", null)).toBe(true);
  });
});

describe("branch options", () => {
  it("lists the active branches of the client, plus the one already saved", () => {
    expect(branchesOfClient(branches, "X").map((b) => b.id)).toEqual(["f1"]);
    expect(branchesOfClient(branches, "X", "f2").map((b) => b.id)).toEqual(["f1", "f2"]);
  });

  it("names the client when the list covers more than one", () => {
    const clients = [{ id: "X", name: "Alfa" }, { id: "Y", name: "Beta" }];
    expect(branchItems(branches, clients, ["X"]).map((i) => i.label)).toContain("f1");
    expect(branchItems(branches, clients).map((i) => i.label)).toContain("Beta — g1");
  });

  it("drops selected branches of clients that are no longer picked", () => {
    expect(pruneBranchIds(["f1", "g1"], branches, ["X"])).toEqual(["f1"]);
    expect(pruneBranchIds(["f1", "g1"], branches, [])).toEqual(["f1", "g1"]);
  });
});

import { describe, expect, it } from "vitest";
import { autoPickSingle, departmentsForClient, pruneSelection, requestersForDepartments } from "./demand-cascade";

const requesters = [
  { id: "A", clientIds: ["X"] },
  { id: "B", clientIds: ["X"] },
  { id: "C", clientIds: ["Y"] },
  { id: "L", clientIds: [] },
  { id: "M", clientIds: ["X", "Y"] },
];
const departments = [
  { id: "dB", clientIds: ["X"], requesterIds: ["A"] },
  { id: "dD", clientIds: ["X"], requesterIds: ["B"] },
  { id: "dY", clientIds: ["Y"], requesterIds: ["C"] },
  { id: "dShared", clientIds: ["X"], requesterIds: ["A", "B"] },
  { id: "dMulti", clientIds: ["X", "Y"], requesterIds: ["B", "C"] },
];

describe("departmentsForClient", () => {
  it("lists only the client's departments", () => {
    expect(departmentsForClient(departments, "X").map((d) => d.id)).toEqual(["dB", "dD", "dShared", "dMulti"]);
  });

  it("lists a department shared by several clients for each of them", () => {
    expect(departmentsForClient(departments, "Y").map((d) => d.id)).toEqual(["dY", "dMulti"]);
  });

  it("lists nothing without a client, except kept ids", () => {
    expect(departmentsForClient(departments, "")).toEqual([]);
    expect(departmentsForClient(departments, "", ["dB"]).map((d) => d.id)).toEqual(["dB"]);
  });
});

describe("requestersForDepartments", () => {
  const ids = (clientId: string, departmentIds: string[], keep: string[] = []) =>
    requestersForDepartments(requesters, departments, clientId, departmentIds, keep).map((r) => r.id);

  it("lists the requesters of one department", () => {
    expect(ids("X", ["dB"])).toEqual(["A"]);
  });

  it("unions the requesters of several departments", () => {
    expect(ids("X", ["dB", "dD"])).toEqual(["A", "B"]);
  });

  it("skips a department's requester that doesn't belong to the demand's client", () => {
    expect(ids("X", ["dMulti"])).toEqual(["B"]);
    expect(ids("Y", ["dMulti"])).toEqual(["C"]);
  });

  it("keeps an already-saved legacy requester listed", () => {
    expect(ids("X", ["dB"], ["L"])).toEqual(["A", "L"]);
  });

  it("lists nothing without departments", () => {
    expect(ids("X", [])).toEqual([]);
  });
});

describe("pruneSelection", () => {
  it("drops ids that are no longer options", () => {
    expect(pruneSelection(["dB", "dD"], [{ id: "dB" }])).toEqual(["dB"]);
  });
});

describe("autoPickSingle", () => {
  it("picks the only option when nothing is selected", () => {
    expect(autoPickSingle([], [{ id: "A" }])).toEqual(["A"]);
  });

  it("leaves it empty when there is more than one option", () => {
    expect(autoPickSingle([], [{ id: "A" }, { id: "B" }])).toEqual([]);
  });

  it("keeps an existing selection", () => {
    expect(autoPickSingle(["B"], [{ id: "A" }])).toEqual(["B"]);
  });
});

import { describe, expect, it } from "vitest";
import { applyListChange, resolveBulkSchedule } from "./demand-bulk";
import { toTimeValue } from "./demand-schedule";

describe("applyListChange", () => {
  it("keeps the list without a change", () => {
    expect(applyListChange(["a", "b"], undefined)).toEqual(["a", "b"]);
  });

  it("adds without duplicating", () => {
    expect(applyListChange(["a", "b"], { mode: "add", ids: ["b", "c"] })).toEqual(["a", "b", "c"]);
  });

  it("replaces the whole list", () => {
    expect(applyListChange(["a", "b"], { mode: "replace", ids: ["c", "c"] })).toEqual(["c"]);
  });

  it("removes only the chosen ids", () => {
    expect(applyListChange(["a", "b"], { mode: "remove", ids: ["a", "z"] })).toEqual(["b"]);
    expect(applyListChange(["a"], { mode: "remove", ids: ["a"] })).toEqual([]);
  });
});

describe("resolveBulkSchedule", () => {
  const existing = {
    date: new Date("2026-10-01T00:00:00.000Z"),
    startTime: new Date("2026-10-01T08:30:00.000Z"),
    endTime: new Date("2026-10-01T10:00:00.000Z"),
  };
  const overnight = { ...existing, startTime: new Date("2026-10-01T21:00:00.000Z"), endTime: new Date("2026-10-02T02:00:00.000Z") };
  const sameDay = { date: "2026-10-01", endDate: "2026-10-01" };

  it("reads the stored UTC wall-clock time", () => {
    expect(toTimeValue(existing.startTime)).toBe("08:30");
  });

  it("sends nothing when no date/time changes", () => {
    expect(resolveBulkSchedule(existing, {})).toEqual({});
  });

  it("completes the time that didn't change", () => {
    expect(resolveBulkSchedule(existing, { endTime: "12:00" })).toEqual({ ...sameDay, startTime: "08:30", endTime: "12:00" });
    expect(resolveBulkSchedule(existing, { startTime: "07:00" })).toEqual({ ...sameDay, startTime: "07:00", endTime: "10:00" });
  });

  it("moves both times to the new date", () => {
    expect(resolveBulkSchedule(existing, { date: "2026-10-05" })).toEqual({
      date: "2026-10-05",
      endDate: "2026-10-05",
      startTime: "08:30",
      endTime: "10:00",
    });
  });

  it("keeps an overnight demand ending on the next day", () => {
    expect(resolveBulkSchedule(overnight, { date: "2026-10-31" })).toEqual({
      date: "2026-10-31",
      endDate: "2026-11-01",
      startTime: "21:00",
      endTime: "02:00",
    });
  });

  it("brings it back to one day when both times are typed", () => {
    expect(resolveBulkSchedule(overnight, { startTime: "08:00", endTime: "09:00" })).toEqual({ ...sameDay, startTime: "08:00", endTime: "09:00" });
  });
});

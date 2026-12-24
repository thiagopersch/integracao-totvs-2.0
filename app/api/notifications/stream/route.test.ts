import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const unsubscribe = vi.fn();
vi.mock("@/lib/tenant", () => ({ getRequestContext: vi.fn(async () => ({ userId: "u1" })) }));
vi.mock("@/lib/notification-events", () => ({ subscribe: vi.fn(() => unsubscribe) }));

import { GET } from "./route";

describe("GET /api/notifications/stream", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    unsubscribe.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("closes on its own before the 300 s function limit and releases the subscription", async () => {
    const response = await GET(new Request("http://localhost/api/notifications/stream"));
    const text = response.text();

    await vi.advanceTimersByTimeAsync(299_000);

    expect(await text).toContain("event: ready");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

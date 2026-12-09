import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("axios", async (importOriginal) => {
  const actual = await importOriginal<typeof import("axios")>();
  return { ...actual, default: { post, isAxiosError: actual.isAxiosError } };
});
vi.mock("@/lib/prisma", () => ({ prisma: { soapLog: { create: vi.fn(async () => ({ id: "log" })) } } }));
vi.mock("@/lib/redis", () => ({ redis: null }));
vi.mock("@/services/notification.service", () => ({ notificationService: { create: vi.fn() } }));
vi.mock("@/lib/integration-config", () => ({
  clampTimeout: () => 1000,
  getIntegrationConfig: async () => ({ timeoutMs: 1000, maxRetries: 3, retryDelayMs: 0 }),
}));

import { soapService } from "./soap.service";

const tbc = { link: "https://rm.example", user: "u", password: "p", notRequiredLicense: false };
const request = (method: "CHECKSERVICEACTIVITY" | "READVIEW" | "SAVERECORD") => ({
  tbc,
  wsName: "wsDataServer" as const,
  method,
  xml: "<x />",
});
const ok = (data: string) => ({ data, status: 200 }) as AxiosResponse;
const httpError = (status: number, data = "") =>
  new AxiosError(`Request failed with status code ${status}`, undefined, undefined, undefined, { status, data } as AxiosResponse);

beforeEach(() => {
  post.mockReset();
});

describe("soapService.dispatch", () => {
  it("reports a Fault sent with HTTP 500 with its message and does not retry", async () => {
    post.mockRejectedValue(httpError(500, "<s:Envelope><s:Body><s:Fault><faultstring>Erro do RM</faultstring></s:Fault></s:Body></s:Envelope>"));
    await expect(soapService.dispatch(request("READVIEW"), "org")).rejects.toThrow("Erro do RM");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("retries a read on 5xx but never a write", async () => {
    post.mockRejectedValue(httpError(503));
    await expect(soapService.dispatch(request("READVIEW"), "org")).rejects.toThrow("503");
    expect(post).toHaveBeenCalledTimes(3);

    post.mockClear();
    await expect(soapService.dispatch(request("SAVERECORD"), "org")).rejects.toThrow("503");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("falls back to /IRMSServer when the service port has no CheckServiceActivity", async () => {
    post.mockRejectedValueOnce(httpError(404)).mockResolvedValueOnce(ok("<CheckServiceActivityResult>true</CheckServiceActivityResult>"));
    const response = await soapService.dispatch(request("CHECKSERVICEACTIVITY"), "org");
    expect(response.xmlResponse).toBe("true");
    expect(post.mock.calls.map((call) => call[0])).toEqual([
      "https://rm.example/wsDataServer/IwsDataServer",
      "https://rm.example/wsDataServer/IRMSServer",
    ]);
  });
});

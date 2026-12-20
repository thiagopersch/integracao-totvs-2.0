import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { AiClientConfig, AiProviderId } from "./types";

/** The provider is overloaded, rate limiting or unreachable: another route may still answer. */
export class AiUnavailableError extends Error {
  name = "AiUnavailableError";
}

const OF_PROVIDER: Record<AiProviderId, string> = { ANTHROPIC: "da Anthropic", OPENAI: "da OpenAI", GEMINI: "do Gemini" };

/** `instanceof` that tolerates a class the loaded SDK doesn't expose (e.g. a mocked one). */
const isA = (error: unknown, type: unknown) => typeof type === "function" && error instanceof type;

/** The one place that decides which provider failures are temporary; null for everything else
 *  (wrong key, unknown model, refusal...), which another route must not hide. */
export function unavailableError(provider: AiProviderId, error: unknown): AiUnavailableError | null {
  if (error instanceof AiUnavailableError) return error;
  if (!(error instanceof Error)) return null;
  if (isA(error, Anthropic.APIUserAbortError) || isA(error, OpenAI.APIUserAbortError)) return null;

  const of = OF_PROVIDER[provider];
  const { status } = error as { status?: unknown };
  if (status === 429) return new AiUnavailableError(`Limite de uso da API ${of} atingido — tente novamente em instantes`);
  // Anthropic reports an overload that happens mid-stream without a status.
  if ((typeof status === "number" && status >= 500) || /overloaded_error/.test(error.message)) {
    const code = typeof status === "number" ? ` (${status})` : "";
    return new AiUnavailableError(`A API ${of} está sobrecarregada ou fora do ar${code} — tente novamente em instantes`);
  }
  if (
    isA(error, Anthropic.APIConnectionError) ||
    isA(error, OpenAI.APIConnectionError) ||
    (error instanceof TypeError && /fetch/i.test(error.message))
  ) {
    return new AiUnavailableError(`Erro na API ${of} (rede): não foi possível conectar`);
  }
  return null;
}

/** Runs `run` on the configured route and, while it stays unavailable, on each backup in turn.
 *  `signal` is the time limit of the whole chain; `run` gets the one of its own route, which also
 *  fires when that route alone is over its `routeTimeoutSeconds` — then the next route is tried. */
export async function withFallback<T>(
  config: AiClientConfig,
  signal: AbortSignal,
  run: (route: AiClientConfig, routeSignal: AbortSignal) => Promise<T>,
  /** Return false when part of the answer was already shown, so two answers never get mixed. */
  canSwitch: () => boolean = () => true
): Promise<T> {
  const routes: AiClientConfig[] = [config, ...(config.fallbacks ?? []).map((route) => ({ ...config, ...route, fallbacks: undefined }))];
  for (let i = 0; ; i++) {
    const { routeTimeoutSeconds } = routes[i];
    const routeSignal = routeTimeoutSeconds ? AbortSignal.any([signal, AbortSignal.timeout(routeTimeoutSeconds * 1000)]) : signal;
    try {
      return await run(routes[i], routeSignal);
    } catch (error) {
      // Only this route's own limit: the chain still has time, so it counts as "unavailable".
      const timedOut = routeSignal.aborted && !signal.aborted;
      const unavailable = timedOut
        ? new AiUnavailableError(`${routes[i].model} não respondeu em ${routeTimeoutSeconds} s`)
        : unavailableError(routes[i].provider, error);
      if (!unavailable) throw error;
      const next = routes[i + 1];
      if (!next || signal.aborted || !canSwitch()) {
        if (i === 0) throw unavailable;
        throw new AiUnavailableError(`${unavailable.message}. As rotas reserva também foram tentadas.`);
      }
      console.warn(`[ai] ${routes[i].provider}/${routes[i].model} unavailable, trying ${next.provider}/${next.model}`);
    }
  }
}

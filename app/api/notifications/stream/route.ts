import { getRequestContext } from "@/lib/tenant";
import { subscribe } from "@/lib/notification-events";

// No `dynamic`/`runtime` segment config here — incompatible with this project's
// `cacheComponents` (see next.config.ts). getRequestContext() below reads cookies via
// auth(), a request-time API, which already excludes this route from prerendering.

const HEARTBEAT_INTERVAL_MS = 25_000;
// Ends the stream before the function's 300 s limit would kill it (a runtime timeout error on every
// connection). EventSource reconnects by itself, and the bell reloads what it may have missed.
const MAX_STREAM_MS = 270_000;

export async function GET(request: Request) {
  const { userId } = await getRequestContext();

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      let closed = false;

      function send(event: string, data: unknown) {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Client already gone — cleanup below will run on the abort event.
        }
      }

      send("ready", { ok: true });

      const unsubscribe = subscribe(userId, (notification) => send("notification", notification));

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": heartbeat\n\n"));
        } catch {
          // ignore — cleanup runs on abort
        }
      }, HEARTBEAT_INTERVAL_MS);

      const lifetime = setTimeout(close, MAX_STREAM_MS);

      function close() {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(lifetime);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      }

      request.signal.addEventListener("abort", close);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

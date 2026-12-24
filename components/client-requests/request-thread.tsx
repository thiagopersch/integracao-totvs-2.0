import { LocalDateTime } from "@/components/shared/local-date-time"
import type { RequestView } from "@/services/client-request.service"

/** The description followed by the answers, oldest first. */
export function RequestThread({ request }: { request: RequestView }) {
  const entries = [
    { id: request.id, authorName: request.authorName, fromTeam: false, body: request.description, createdAt: request.createdAt },
    ...request.messages,
  ]
  return (
    <ul className="space-y-3">
      {entries.map((entry) => (
        <li key={entry.id} className="rounded-lg border border-border p-3 text-sm">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{entry.authorName}</span>
            {entry.fromTeam ? " · equipe" : ""} · <LocalDateTime value={entry.createdAt} />
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words">{entry.body}</p>
        </li>
      ))}
    </ul>
  )
}

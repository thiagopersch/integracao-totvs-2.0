// Cached reads used by Server Components. Deliberately NOT a "use server" module: every export of a
// "use server" file is a public POST endpoint, and these take organizationId/allowedClientIds as
// trusted arguments (a requirement of "use cache", which can't read the session) — exposing them
// would let a caller read another tenant's data. Callers resolve the request context first.

import { cacheTag } from "next/cache";
import { messageTemplateService } from "@/services/message-template.service";
import type { MessageTemplateScope } from "@/services/message-template.service";
import type { ListParams } from "@/types/common";

// `scope` (organization + user + admin flag) is part of the cache key: each user only gets their own templates.
export async function listMessageTemplates(params: ListParams, scope: MessageTemplateScope) {
  "use cache";
  cacheTag("message_templates");
  return messageTemplateService.list(params, scope);
}

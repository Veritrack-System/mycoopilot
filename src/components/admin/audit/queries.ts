import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { getAuditEntry, listAuditLogs } from "@/functions/audit";
import type { AuditSearch } from "./search";

export function auditQuery(search: AuditSearch) {
  const input = {
    page: search.page,
    ...(search.q ? { q: search.q } : {}),
    ...(search.area ? { area: search.area } : {}),
    ...(search.actorId ? { actorId: search.actorId } : {}),
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
  };
  return queryOptions({
    queryKey: ["admin", "audit", input],
    queryFn: () => listAuditLogs({ data: input }),
    placeholderData: keepPreviousData,
  });
}

export function auditEntryQuery(id: string) {
  return queryOptions({
    queryKey: ["admin", "audit", "entry", id],
    queryFn: () => getAuditEntry({ data: { id } }),
  });
}

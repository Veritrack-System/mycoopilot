import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { getContact, listContacts } from "@/functions/contacts";

export function contactsQuery(search: { q?: string | undefined; page: number }) {
  return queryOptions({
    queryKey: ["admin", "contacts", search],
    queryFn: () => listContacts({ data: search }),
    placeholderData: keepPreviousData,
  });
}

export function contactQuery(id: string) {
  return queryOptions({
    queryKey: ["admin", "contacts", id],
    queryFn: () => getContact({ data: { id } }),
  });
}

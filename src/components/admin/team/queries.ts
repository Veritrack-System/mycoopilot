import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { listInvitations, listMembers, roleChoices } from "@/functions/team";
import { inviteStatus, memberStatus, type TeamSearch } from "./search";

export function membersQuery(search: TeamSearch) {
  const input = { q: search.q, status: memberStatus(search), page: search.page };
  return queryOptions({
    queryKey: ["admin", "team", "members", input],
    queryFn: () => listMembers({ data: input }),
    placeholderData: keepPreviousData,
  });
}

export function invitationsQuery(search: TeamSearch) {
  const input = { status: inviteStatus(search), page: search.page };
  return queryOptions({
    queryKey: ["admin", "team", "invitations", input],
    queryFn: () => listInvitations({ data: input }),
    placeholderData: keepPreviousData,
  });
}

export function roleChoicesQuery() {
  return queryOptions({
    queryKey: ["admin", "team", "roles"],
    queryFn: () => roleChoices(),
  });
}

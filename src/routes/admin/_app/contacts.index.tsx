import { createFileRoute } from "@tanstack/react-router";

import { ContactsPage } from "@/components/admin/contacts/ContactsPage";
import { contactsQuery } from "@/components/admin/contacts/queries";
import { contactsSearchSchema } from "@/components/admin/contacts/search";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

export const Route = createFileRoute("/admin/_app/contacts/")({
  validateSearch: (search) => contactsSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(contactsQuery(deps)).catch(() => undefined);
  },
  staticData: { adminTitle: "Contacts" },
  component: ContactsRoute,
});

function ContactsRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <RequirePermission session={session} permission="contacts.read" area="contacts">
      {() => <ContactsPage search={search} />}
    </RequirePermission>
  );
}

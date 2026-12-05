import { createFileRoute } from "@tanstack/react-router";

import { ContactDetail } from "@/components/admin/contacts/ContactDetail";
import { contactQuery } from "@/components/admin/contacts/queries";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

export const Route = createFileRoute("/admin/_app/contacts/$contactId")({
  loader: async ({ context, params }) => {
    await context.queryClient.ensureQueryData(contactQuery(params.contactId)).catch(() => undefined);
  },
  staticData: { adminTitle: "Contact" },
  component: ContactRoute,
});

function ContactRoute() {
  const { session } = Route.useRouteContext();
  const { contactId } = Route.useParams();
  return (
    <RequirePermission session={session} permission="contacts.read" area="contacts">
      {() => <ContactDetail contactId={contactId} />}
    </RequirePermission>
  );
}

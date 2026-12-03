import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ContentEditor } from "@/components/admin/content/ContentEditor";
import { contentEditorQuery } from "@/components/admin/content/queries";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { CONTENT_SECTIONS, type ContentSectionId } from "@/content/sections";

const sectionIds = CONTENT_SECTIONS.map((section) => section.id) as [
  ContentSectionId,
  ...ContentSectionId[],
];
const searchSchema = z.object({
  section: z.enum(sectionIds).catch("hero"),
});

export const Route = createFileRoute("/admin/_app/content")({
  validateSearch: (search) => searchSchema.parse(search),
  // Awaited so the server sends the finished editor. Without it the server draws a skeleton,
  // the browser draws the editor, and React throws the server HTML away. Errors fall through
  // to the editor's inline error state.
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(contentEditorQuery).catch(() => undefined);
  },
  staticData: { adminTitle: "Content" },
  component: ContentRoute,
});

function ContentRoute() {
  const { session } = Route.useRouteContext();
  const { section } = Route.useSearch();
  const navigate = Route.useNavigate();
  if (session.status !== "ok" || !session.admin.permissions.includes("content.read")) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>You don't have access to content</EmptyTitle>
          <EmptyDescription>Ask the owner to grant content.read if you need to edit the site.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <ContentEditor
      admin={session.admin}
      section={section}
      onSection={(id) => void navigate({ search: { section: id } })}
    />
  );
}

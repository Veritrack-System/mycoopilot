import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";

import { HomePage } from "@/components/site/HomePage";
import { SiteHeader } from "@/components/site/SiteHeader";
import { revisionPreviewQuery } from "@/content/queries";

export const Route = createFileRoute("/preview/home/$revisionId")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(revisionPreviewQuery(params.revisionId)),
  headers: () => ({ "Cache-Control": "no-store" }),
  head: ({ loaderData }) => ({
    meta: [
      { title: `Preview v${loaderData?.version ?? "?"} · COOPilot` },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PreviewHome,
  errorComponent: PreviewError,
});

function PreviewHome() {
  const { revisionId } = Route.useParams();
  const { data } = useSuspenseQuery(revisionPreviewQuery(revisionId));
  return (
    <>
      <SiteHeader />
      <HomePage content={data.content} />
    </>
  );
}

function PreviewError({ error }: ErrorComponentProps) {
  if (isAuthError(error)) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold tracking-tight">Sign in to preview</h1>
          <p className="mt-2 text-sm text-muted-foreground">You need to be signed in to see this version.</p>
          <div className="mt-6">
            <Link
              to="/admin/sign-in"
              search={{ next: "/admin/content" }}
              className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <p className="text-sm">This version doesn't exist.</p>
    </div>
  );
}

function isAuthError(error: unknown): boolean {
  const record = error as { status?: number; data?: { code?: string }; cause?: { code?: string } };
  const code = record.data?.code ?? record.cause?.code;
  return code === "unauthenticated" || code === "forbidden" || record.status === 401 || record.status === 403;
}

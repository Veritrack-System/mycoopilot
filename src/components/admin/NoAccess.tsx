import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { authClient } from "@/lib/auth-client";

export function NoAccess({ email }: { email: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No access</EmptyTitle>
          <EmptyDescription>
            {email ? `${email} isn't a member of this workspace.` : "This account isn't a member of this workspace."}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              await authClient.signOut();
              queryClient.clear();
              await navigate({ to: "/admin/sign-in" });
            }}
          >
            Sign out
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}

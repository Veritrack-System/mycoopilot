import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { EmptyState } from "@/components/admin/kit/states";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function NoAccess({ email }: { email: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <EmptyState
        title="No access"
        description={email ? `${email} isn't a member of this workspace.` : "This account isn't a member of this workspace."}
        action={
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
        }
      />
    </main>
  );
}

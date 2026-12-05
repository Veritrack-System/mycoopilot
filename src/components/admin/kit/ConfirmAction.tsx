import type { ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useStep } from "./useStep";

/**
 * A yes/no question before a risky change: revoke, disable, delete, cancel.
 *
 * Unlike a plain AlertDialogAction (which closes on click), this stays open while the
 * action runs, shows the button as busy, and closes only when `onConfirm` resolves to
 * `true`. Return `false` to keep it open (for example after showing a field error).
 *
 *   <ConfirmAction
 *     open={open} onOpenChange={setOpen}
 *     title="Revoke this invitation?" description="The link stops working at once."
 *     confirmLabel="Revoke" destructive
 *     onConfirm={async () => { const r = await revokeInvitation(...); return r.ok; }}
 *   />
 */
export function ConfirmAction({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<boolean>;
  /** Optional fields between the text and the buttons, such as a reason box. */
  children?: ReactNode;
}) {
  const { busy, run } = useStep();

  return (
    <AlertDialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (await onConfirm()) onOpenChange(false);
              })
            }
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

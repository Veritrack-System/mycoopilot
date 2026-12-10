import type { FormEvent, ReactNode } from "react";

import {
  Frame,
  FrameDescription,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/reui/frame";
import { Button } from "@/components/ui/button";

/**
 * One block of settings that saves on its own (Settings, Integrations, Availability).
 *
 * - Title + one-line description at the top; fields in the panel.
 * - Footer: a note on the left (what saving changes), Reset + Save on the right.
 *   Both stay disabled until something changed (`dirty`), and while saving (`saving`).
 * - Pressing Enter in a field submits, like any form.
 * - Read-only members: pass `readOnly` and the footer says why instead of showing buttons.
 */
export function SettingsSection({
  title,
  description,
  children,
  dirty,
  saving,
  onSave,
  onReset,
  note,
  readOnly = false,
  readOnlyReason = "You can view these settings but not change them.",
  action,
  footer = true,
  resetLabel = "Reset",
  saveLabel = "Save",
}: {
  title: string;
  description: string;
  children: ReactNode;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
  /** Short consequence of saving, e.g. "Existing bookings don't move." */
  note?: string;
  readOnly?: boolean;
  readOnlyReason?: string;
  /** Optional control in the header's right corner, e.g. a status Badge. */
  action?: ReactNode;
  /** False when each change saves on its own, so Reset and Save would never apply. */
  footer?: boolean;
  resetLabel?: string;
  saveLabel?: string;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    if (dirty && !saving && !readOnly) onSave();
  }

  return (
    // The form wraps the Frame (not the other way round): Frame styles its direct children.
    <form onSubmit={submit} noValidate className="min-w-0">
      <Frame spacing="sm">
        <FrameHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <FrameTitle>{title}</FrameTitle>
            <FrameDescription>{description}</FrameDescription>
          </div>
          {action}
        </FrameHeader>
        <FramePanel>
          <fieldset disabled={readOnly || saving} className="flex min-w-0 flex-col gap-4">
            {children}
          </fieldset>
        </FramePanel>
        {footer ? (
        <FrameFooter className="flex-row flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {readOnly ? readOnlyReason : (note ?? "")}
          </p>
          {readOnly ? null : (
            <div className="ml-auto flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!dirty || saving}
                onClick={onReset}
              >
                {resetLabel}
              </Button>
              <Button type="submit" size="sm" disabled={!dirty || saving}>
                {saving ? "Saving…" : saveLabel}
              </Button>
            </div>
          )}
        </FrameFooter>
        ) : null}
      </Frame>
    </form>
  );
}

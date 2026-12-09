import type { ReactNode } from "react";

/**
 * The reading column for settings-style pages.
 * One width, centered, so each page does not repeat the alignment.
 */
export function PageColumn({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6">{children}</div>;
}

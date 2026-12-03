import { createContext, useContext, type ReactNode } from "react";

import type { ContentIssue } from "@/content/issues";
import type { ContentSectionId } from "@/content/sections";

type IssuesContextValue = {
  issues: ContentIssue[];
  issueByPath: Map<string, string>;
  section: ContentSectionId;
  setSection: (id: ContentSectionId) => void;
};

const IssuesContext = createContext<IssuesContextValue | null>(null);

export function IssuesProvider({ value, children }: { value: IssuesContextValue; children: ReactNode }) {
  return <IssuesContext.Provider value={value}>{children}</IssuesContext.Provider>;
}

export function useEditorIssues() {
  const value = useContext(IssuesContext);
  if (!value) throw new Error("useEditorIssues must be used inside the content editor.");
  return value;
}

import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTENT_SECTIONS, sectionForPath, type ContentSectionId } from "@/content/sections";
import { useEditorIssues } from "./issues-context";

export function SectionNav() {
  const { issues, section, setSection } = useEditorIssues();
  const counts = new Map<ContentSectionId, number>();
  for (const issue of issues) {
    const id = sectionForPath(issue.path);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return (
    <>
      <div className="lg:hidden">
        <Select value={section} onValueChange={(value) => setSection(value as ContentSectionId)}>
          <SelectTrigger size="sm" aria-label="Sections">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CONTENT_SECTIONS.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.label}
                {(counts.get(item.id) ?? 0) > 0 ? ` (${counts.get(item.id)})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Frame className="hidden lg:flex">
        <FramePanel>
          <nav aria-label="Sections" className="flex flex-col gap-1">
            {CONTENT_SECTIONS.map((item) => {
              const count = counts.get(item.id) ?? 0;
              const current = item.id === section;
              return (
                <Button
                  key={item.id}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-between"
                  aria-current={current ? "true" : undefined}
                  onClick={() => setSection(item.id)}
                >
                  <span>{item.label}</span>
                  {count > 0 ? <Badge variant="warning-light">{count}</Badge> : null}
                </Button>
              );
            })}
          </nav>
        </FramePanel>
      </Frame>
    </>
  );
}

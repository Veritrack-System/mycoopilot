import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTENT_SECTIONS, sectionForPath, type ContentSectionId } from "@/content/sections";
import { cn } from "@/lib/utils";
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
      <div className="min-w-0 lg:hidden">
        <Select value={section} onValueChange={(value) => setSection(value as ContentSectionId)}>
          <SelectTrigger size="sm" aria-label="Sections" className="w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CONTENT_SECTIONS.map((item, index) => {
              const count = counts.get(item.id) ?? 0;
              return (
                <SelectItem key={item.id} value={item.id}>
                  {String(index + 1).padStart(2, "0")} {item.label}
                  {count > 0 ? ` (${count})` : ""}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>
      <nav aria-label="Sections" className="sticky top-32 hidden min-w-0 flex-col gap-0.5 self-start lg:flex">
        {CONTENT_SECTIONS.map((item, index) => {
          const count = counts.get(item.id) ?? 0;
          const current = item.id === section;
          return (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              size="sm"
              className={cn(
                "w-full justify-start",
                current ? "bg-muted font-medium text-foreground" : "font-normal text-muted-foreground",
              )}
              aria-current={current ? "location" : undefined}
              onClick={() => setSection(item.id)}
            >
              <span
                className={cn(
                  "w-5 shrink-0 text-xs tabular-nums",
                  current ? "text-primary" : "text-muted-foreground",
                )}
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
              {count > 0 ? <span className="text-xs tabular-nums text-muted-foreground">{count}</span> : null}
            </Button>
          );
        })}
      </nav>
    </>
  );
}

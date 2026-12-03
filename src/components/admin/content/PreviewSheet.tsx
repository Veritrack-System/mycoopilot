import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export function PreviewButton({
  revisionId,
  editSeq,
  onOpen,
}: {
  revisionId: string;
  editSeq: number;
  onOpen: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState<"390" | "1440">("390");

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          await onOpen();
          setOpen(true);
        }}
      >
        Preview
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full sm:max-w-none lg:w-[460px]">
          <SheetHeader>
            <SheetTitle>Preview</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-4">
            <div className="flex items-center justify-between gap-2">
              <ToggleGroup
                type="single"
                size="sm"
                value={width}
                onValueChange={(value) => {
                  if (value === "390" || value === "1440") setWidth(value);
                }}
              >
                <ToggleGroupItem value="390">Phone</ToggleGroupItem>
                <ToggleGroupItem value="1440">Desktop</ToggleGroupItem>
              </ToggleGroup>
              <Button type="button" variant="outline" size="sm" asChild>
                <a href={`/preview/home/${revisionId}`} target="_blank" rel="noopener noreferrer">
                  Open in new tab
                </a>
              </Button>
            </div>
            <div className="overflow-auto">
              <iframe
                key={editSeq}
                title="Homepage preview"
                src={`/preview/home/${revisionId}`}
                style={{ width: `${width}px`, height: "80vh" }}
              />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

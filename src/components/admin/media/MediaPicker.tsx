import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { MediaAsset } from "@/functions/media";
import { sizedImage } from "@/lib/image-url";
import { mediaListQuery } from "./queries";
import { UploadDialog } from "./UploadDialog";

export function MediaPicker({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (asset: MediaAsset) => void;
}) {
  const list = useQuery(mediaListQuery);
  const [chosen, setChosen] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const rows = list.data ?? [];
  const selected = rows.find((row) => row.id === chosen);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Choose image</DialogTitle>
            <DialogDescription>Used for the founder portrait.</DialogDescription>
          </DialogHeader>
          {rows.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No images yet</EmptyTitle>
                <EmptyDescription>Upload one, then choose it here.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
                  Upload new
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <ul className="flex min-h-0 flex-col gap-2 overflow-auto">
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 text-left text-sm"
                    aria-pressed={chosen === row.id}
                    onClick={() => setChosen(row.id)}
                  >
                    <img
                      src={sizedImage(row.url, 480)}
                      alt={row.alt}
                      width={40}
                      height={40}
                      className="size-10 object-cover"
                    />
                    <span className="min-w-0 truncate">{row.alt || "Untitled"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setUploadOpen(true)}>
              Upload new
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selected}
              onClick={() => {
                if (!selected) return;
                onSelect(selected);
                onOpenChange(false);
              }}
            >
              Use image
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={(asset) => {
          setChosen(asset.id);
          setUploadOpen(false);
        }}
      />
    </>
  );
}

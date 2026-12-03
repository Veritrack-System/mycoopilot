import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createMediaUpload, finalizeMediaUpload } from "@/functions/media";
import { useFileUpload } from "@/hooks/use-file-upload";

export function UploadDialog({
  open,
  onOpenChange,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded?: (asset: { id: string; alt: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [alt, setAlt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    publicId: string;
    uploadUrl: string;
    fields: Record<string, string>;
  } | null>(null);
  const [upload, actions] = useFileUpload({
    accept: "image/jpeg,image/png,image/webp,image/avif",
    maxSize: 5 * 1024 * 1024,
    multiple: false,
  });
  const file = upload.files[0]?.file instanceof File ? upload.files[0].file : null;

  const finish = useMutation({
    mutationFn: async (publicId: string) => finalizeMediaUpload({ data: { publicId, alt: alt.trim() } }),
    onSuccess: async (asset) => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
      toast.success("Image uploaded");
      onUploaded?.(asset);
      onOpenChange(false);
      setAlt("");
      setPending(null);
      actions.clearFiles();
    },
    onError: () => setError("The image uploaded but couldn't be recorded. Retry."),
  });

  async function uploadFile() {
    if (!file || alt.trim().length < 1) {
      setError("Add alt text, then upload.");
      return;
    }
    setError(null);
    try {
      const signed = pending ?? (await createMediaUpload());
      setPending({ publicId: signed.publicId, uploadUrl: signed.uploadUrl, fields: signed.fields });
      if (!pending) {
        const body = new FormData();
        for (const [key, value] of Object.entries(signed.fields)) body.append(key, value);
        body.append("file", file);
        const response = await fetch(signed.uploadUrl, { method: "POST", body });
        if (!response.ok) {
          setError("The image couldn't be stored. Try a smaller JPEG, PNG, WebP or AVIF.");
          return;
        }
      }
      await finish.mutateAsync(signed.publicId);
    } catch {
      setError("Upload failed. Try again.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload image</DialogTitle>
          <DialogDescription>JPEG, PNG, WebP or AVIF, up to 5 MB.</DialogDescription>
        </DialogHeader>
        <button
          type="button"
          className="flex min-h-24 items-center justify-center border border-dashed text-sm text-muted-foreground"
          onClick={actions.openFileDialog}
          onDragEnter={actions.handleDragEnter}
          onDragLeave={actions.handleDragLeave}
          onDragOver={actions.handleDragOver}
          onDrop={actions.handleDrop}
        >
          {file ? file.name : "Drop an image or choose a file"}
        </button>
        <input {...actions.getInputProps()} className="sr-only" />
        {upload.files[0]?.preview ? (
          <img src={upload.files[0].preview} alt="" className="max-h-40 object-contain" />
        ) : null}
        <Field>
          <FieldLabel htmlFor="alt">Alt text</FieldLabel>
          <Input id="alt" value={alt} maxLength={200} onChange={(event) => setAlt(event.target.value)} />
        </Field>
        {error ? <FieldError>{error}</FieldError> : null}
        <DialogFooter>
          <Button type="button" onClick={() => void uploadFile()} disabled={finish.isPending}>
            {pending && error ? "Retry" : "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

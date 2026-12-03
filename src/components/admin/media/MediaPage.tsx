import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { MoreHorizontalIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/admin/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Badge } from "@/components/reui/badge";
import { DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { Frame, FramePanel } from "@/components/reui/frame";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AdminUser } from "@/functions/admin-context";
import { deleteMediaAsset, updateMediaAsset, type MediaAsset } from "@/functions/media";
import { sizedImage } from "@/lib/image-url";
import { formatBytes } from "./format";
import { mediaListQuery, mediaStatusQuery } from "./queries";
import { UploadDialog } from "./UploadDialog";

export function MediaPage({ admin }: { admin: AdminUser }) {
  const list = useQuery(mediaListQuery);
  const status = useQuery(mediaStatusQuery);
  const [uploadOpen, setUploadOpen] = useState(false);
  const canUpload = admin.permissions.includes("media.upload");
  const storageReady = status.data?.storageReady === true;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Media"
        description="Images used on the website."
        actions={
          canUpload ? (
            storageReady ? (
              <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
                Upload image
              </Button>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>
                    <Button type="button" size="sm" disabled>
                      Upload image
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>Image storage isn't set up</TooltipContent>
              </Tooltip>
            )
          ) : null
        }
      />
      {!storageReady && status.isSuccess ? (
        <Alert variant="warning">
          <AlertTitle>Image storage isn't set up</AlertTitle>
          <AlertDescription>Uploads are off until it is.</AlertDescription>
        </Alert>
      ) : null}
      {list.isError ? (
        <Alert variant="destructive">
          <AlertTitle>The library didn't load</AlertTitle>
          <AlertDescription>Check your connection and try again.</AlertDescription>
          <Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>
            Retry
          </Button>
        </Alert>
      ) : null}
      {list.isPending ? (
        <Skeleton className="h-48" />
      ) : (
        <MediaGrid
          rows={list.data ?? []}
          canDelete={admin.permissions.includes("media.delete")}
          canEdit={canUpload}
          {...(storageReady && canUpload ? { onUpload: () => setUploadOpen(true) } : {})}
        />
      )}
      <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}

function MediaGrid({
  rows,
  canDelete,
  canEdit,
  onUpload,
}: {
  rows: MediaAsset[];
  canDelete: boolean;
  canEdit: boolean;
  onUpload?: () => void;
}) {
  const queryClient = useQueryClient();
  const [altRow, setAltRow] = useState<MediaAsset | null>(null);
  const [alt, setAlt] = useState("");
  const [deleteRow, setDeleteRow] = useState<MediaAsset | null>(null);
  const update = useMutation({
    mutationFn: () => updateMediaAsset({ data: { id: altRow!.id, alt } }),
    onSuccess: async () => {
      toast.success("Alt text saved");
      setAltRow(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
    },
    onError: () => toast.error("Couldn't update alt text."),
  });
  const remove = useMutation({
    mutationFn: () => deleteMediaAsset({ data: { id: deleteRow!.id } }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error("That image is in use.");
        return;
      }
      toast.success("Image deleted");
      setDeleteRow(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
    },
    onError: () => toast.error("Couldn't delete that image."),
  });

  const columns = useMemo<ColumnDef<DataGridFeatures, MediaAsset>[]>(
    () => [
      {
        id: "preview",
        header: "Preview",
        cell: ({ row }) => (
          <img src={sizedImage(row.original.url, 480)} alt={row.original.alt} width={40} height={40} className="size-10 object-cover" />
        ),
      },
      {
        accessorKey: "alt",
        header: "Alt text",
        cell: ({ row }) =>
          row.original.alt ? row.original.alt : <Badge variant="warning-light">Missing</Badge>,
      },
      {
        accessorKey: "bytes",
        header: "Size",
        cell: ({ row }) => <span className="tabular-nums">{formatBytes(row.original.bytes)}</span>,
      },
      {
        id: "dimensions",
        header: "Dimensions",
        cell: ({ row }) =>
          row.original.width && row.original.height ? `${row.original.width}×${row.original.height}` : "—",
      },
      {
        id: "used",
        header: "Used on",
        cell: ({ row }) => (
          <span className="flex flex-wrap gap-1">
            {row.original.usedIn.includes("live") ? <Badge variant="success-light">Live</Badge> : null}
            {row.original.usedIn.includes("draft") ? <Badge variant="info-light">Draft</Badge> : null}
            {row.original.usedIn.length === 0 ? "—" : null}
          </span>
        ),
      },
      {
        accessorKey: "createdAt",
        header: "Uploaded",
        cell: ({ row }) =>
          new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(row.original.createdAt)),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const used = row.original.usedIn.length > 0;
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Actions">
                  <MoreHorizontalIcon aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canEdit ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      setAltRow(row.original);
                      setAlt(row.original.alt);
                    }}
                  >
                    Edit alt text
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onSelect={() => void navigator.clipboard.writeText(row.original.url)}
                >
                  Copy URL
                </DropdownMenuItem>
                {canDelete ? (
                  <DropdownMenuItem
                    disabled={used}
                    onSelect={() => {
                      if (!used) setDeleteRow(row.original);
                    }}
                  >
                    {used ? "Delete (in use)" : "Delete"}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [canDelete, canEdit],
  );

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: rows,
    getRowId: (row: MediaAsset) => row.id,
  });

  if (rows.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No images yet</EmptyTitle>
          <EmptyDescription>Upload a JPEG, PNG, WebP or AVIF to use on the site.</EmptyDescription>
        </EmptyHeader>
        {onUpload ? (
          <EmptyContent>
            <Button type="button" size="sm" onClick={onUpload}>
              Upload image
            </Button>
          </EmptyContent>
        ) : null}
      </Empty>
    );
  }

  return (
    <>
      <Frame>
        <FramePanel className="p-0">
          <DataGrid table={table} recordCount={rows.length} emptyMessage="No images yet." tableLayout={{ dense: true, headerBackground: true }}>
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </DataGridContainer>
          </DataGrid>
        </FramePanel>
      </Frame>
      <Dialog open={altRow !== null} onOpenChange={() => setAltRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit alt text</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="edit-alt">Alt text</FieldLabel>
            <Input id="edit-alt" value={alt} maxLength={200} onChange={(event) => setAlt(event.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" onClick={() => update.mutate()} disabled={alt.trim().length < 1 || update.isPending}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={deleteRow !== null} onOpenChange={() => setDeleteRow(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this image?</AlertDialogTitle>
            <AlertDialogDescription>It will be removed from the library. Pages that don't use it are unaffected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => remove.mutate()} disabled={remove.isPending}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

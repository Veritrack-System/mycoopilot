import { GripVerticalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import {
  Controller,
  useFieldArray,
  useFormContext,
  useWatch,
  type ArrayPath,
  type FieldArray,
  type FieldPath,
  type Path,
} from "react-hook-form";

import { MediaPicker } from "@/components/admin/media/MediaPicker";
import { Alert, AlertDescription } from "@/components/reui/alert";
import { Sortable, SortableItem, SortableItemHandle } from "@/components/reui/sortable";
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
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { HomeSnapshot } from "@/content/schema";
import { useEditorIssues } from "./issues-context";

function issueFor(path: string, issueByPath: Map<string, string>) {
  return issueByPath.get(path);
}

export function TextField({
  name,
  label,
  max,
  description,
}: {
  name: FieldPath<HomeSnapshot>;
  label: string;
  max: number;
  description?: string;
}) {
  const { register, watch } = useFormContext<HomeSnapshot>();
  const { issueByPath } = useEditorIssues();
  const value = String(watch(name) ?? "");
  const error = issueFor(name, issueByPath);
  const id = useId();
  return (
    <Field className="min-w-0" data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        className="min-w-0"
        maxLength={max}
        aria-invalid={Boolean(error)}
        {...register(name)}
        defaultValue={value}
      />
      {value.length > max * 0.8 ? <FieldDescription>{value.length}/{max}</FieldDescription> : null}
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

export function TextAreaField({
  name,
  label,
  max,
  rows = 4,
  description,
}: {
  name: FieldPath<HomeSnapshot>;
  label: string;
  max: number;
  rows?: number;
  description?: string;
}) {
  const { register, watch } = useFormContext<HomeSnapshot>();
  const { issueByPath } = useEditorIssues();
  const value = String(watch(name) ?? "");
  const error = issueFor(name, issueByPath);
  const id = useId();
  return (
    <Field className="min-w-0" data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        className="w-full min-w-0 max-w-full break-words"
        rows={rows}
        maxLength={max}
        aria-invalid={Boolean(error)}
        {...register(name)}
        defaultValue={value}
      />
      {value.length > max * 0.8 ? <FieldDescription>{value.length}/{max}</FieldDescription> : null}
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

export function LinesField({ name, label }: { name: FieldPath<HomeSnapshot>; label: string }) {
  return (
    <FieldGroup>
      <TextField name={`${name}.0` as FieldPath<HomeSnapshot>} label={`${label} — first line`} max={90} />
      <TextField
        name={`${name}.1` as FieldPath<HomeSnapshot>}
        label="Second line (highlighted)"
        max={90}
      />
    </FieldGroup>
  );
}

export function SwitchField({
  name,
  label,
  tone = "primary",
}: {
  name: FieldPath<HomeSnapshot>;
  label: string;
  tone?: "primary" | "success" | "warning" | "info";
}) {
  const { control } = useFormContext<HomeSnapshot>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Field orientation="horizontal" className="w-auto shrink-0">
          <Switch
            tone={tone}
            checked={Boolean(field.value)}
            onCheckedChange={field.onChange}
            aria-label={label}
          />
          <FieldLabel>{label}</FieldLabel>
        </Field>
      )}
    />
  );
}

export function StringListField({
  name,
  label,
  max,
  itemMax,
  multiline,
  description,
}: {
  name: FieldPath<HomeSnapshot>;
  label: string;
  max: number;
  itemMax: number;
  multiline?: boolean;
  description?: string;
}) {
  const { control } = useFormContext<HomeSnapshot>();
  const { issueByPath } = useEditorIssues();
  const values = (useWatch({ control, name }) as string[] | undefined) ?? [];
  const error = issueFor(name, issueByPath);
  const ids = useState(() => values.map(() => crypto.randomUUID()))[0];
  while (ids.length < values.length) ids.push(crypto.randomUUID());

  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => {
        const items = (field.value as string[]) ?? [];
        const rows = items.map((value, index) => ({ id: ids[index] ?? String(index), value }));
        return (
          <FieldSet>
            <FieldLegend>{label}</FieldLegend>
            {description ? <FieldDescription>{description}</FieldDescription> : null}
            {error ? (
              <Alert variant="warning">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Sortable
              value={rows}
              onValueChange={(next) => field.onChange(next.map((row) => row.value))}
              getItemValue={(row) => row.id}
              className="flex flex-col gap-2"
            >
              {rows.map((row, index) => (
                <SortableItem key={row.id} value={row.id} className="flex min-w-0 items-start gap-2">
                  <SortableItemHandle className="mt-2">
                    <GripVerticalIcon className="size-4" aria-hidden="true" />
                    <span className="sr-only">Reorder</span>
                  </SortableItemHandle>
                  {multiline ? (
                    <Textarea
                      className="min-w-0 max-w-full flex-1 break-words"
                      rows={3}
                      maxLength={itemMax}
                      value={row.value}
                      onChange={(event) => {
                        const next = [...items];
                        next[index] = event.target.value;
                        field.onChange(next);
                      }}
                    />
                  ) : (
                    <Input
                      className="min-w-0 flex-1"
                      maxLength={itemMax}
                      value={row.value}
                      onChange={(event) => {
                        const next = [...items];
                        next[index] = event.target.value;
                        field.onChange(next);
                      }}
                    />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0"
                    aria-label="Remove"
                    onClick={() => field.onChange(items.filter((_, i) => i !== index))}
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                </SortableItem>
              ))}
            </Sortable>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={items.length >= max}
              onClick={() => {
                ids.push(crypto.randomUUID());
                field.onChange([...items, ""]);
              }}
            >
              <PlusIcon aria-hidden="true" />
              Add
            </Button>
          </FieldSet>
        );
      }}
    />
  );
}

export function CollectionField<Name extends ArrayPath<HomeSnapshot>>({
  name,
  label,
  max,
  factory,
  children,
}: {
  name: Name;
  label: string;
  max: number;
  factory: () => FieldArray<HomeSnapshot, Name>;
  children: (index: number) => ReactNode;
}) {
  const { control } = useFormContext<HomeSnapshot>();
  const { issueByPath } = useEditorIssues();
  const { fields, append, remove, move } = useFieldArray({ control, name, keyName: "key" });
  const error = issueFor(name, issueByPath);
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
  const values = (useWatch({ control, name }) as unknown[] | undefined) ?? [];

  function itemHasContent(index: number) {
    const item = values[index];
    if (!item || typeof item !== "object") return false;
    return Object.entries(item).some(([key, value]) => {
      if (key === "id" || key === "published" || key === "recommended") return false;
      return typeof value === "string" && value.trim().length > 0;
    });
  }

  return (
    <FieldSet>
      <FieldLegend>{label}</FieldLegend>
      {error ? (
        <Alert variant="warning">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
            <Sortable
              value={fields}
              getItemValue={(item) => item.key}
              onValueChange={() => undefined}
              onMove={({ activeIndex, overIndex }) => move(activeIndex, overIndex)}
              className="flex w-full min-w-0 max-w-full flex-col gap-4"
            >
        {fields.map((field, index) => (
          <SortableItem key={field.key} value={field.key} className="min-w-0">
            <FieldSet className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <SortableItemHandle>
                  <GripVerticalIcon className="size-4" aria-hidden="true" />
                  <span className="sr-only">Reorder</span>
                </SortableItemHandle>
                <p className="min-w-0 flex-1 truncate text-sm font-medium">
                  {(values[index] as { title?: string; question?: string; name?: string; lead?: string } | undefined)
                    ?.title ||
                    (values[index] as { question?: string } | undefined)?.question ||
                    (values[index] as { name?: string } | undefined)?.name ||
                    (values[index] as { lead?: string } | undefined)?.lead ||
                    "New item"}
                </p>
                <SwitchField name={`${name}.${index}.published` as Path<HomeSnapshot>} label="Published" tone="success" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0"
                  aria-label="Remove"
                  onClick={() => (itemHasContent(index) ? setPendingRemove(index) : remove(index))}
                >
                  <Trash2Icon aria-hidden="true" />
                </Button>
              </div>
              {children(index)}
            </FieldSet>
            {index < fields.length - 1 ? <Separator /> : null}
          </SortableItem>
        ))}
      </Sortable>
      <Button type="button" variant="outline" size="sm" disabled={fields.length >= max} onClick={() => append(factory())}>
        <PlusIcon aria-hidden="true" />
        Add
      </Button>
      <AlertDialog open={pendingRemove !== null} onOpenChange={() => setPendingRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this item?</AlertDialogTitle>
            <AlertDialogDescription>This copy will be deleted from the draft.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingRemove !== null) remove(pendingRemove);
                setPendingRemove(null);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FieldSet>
  );
}

export function ImageField({ name }: { name: "founder.portrait" }) {
  const { control, setValue } = useFormContext<HomeSnapshot>();
  const portrait = useWatch({ control, name });
  const [pickerOpen, setPickerOpen] = useState(false);
  return (
    <FieldSet>
      <FieldLegend>Portrait</FieldLegend>
      {portrait ? (
        <p className="text-sm text-muted-foreground">Image selected. Alt text is required.</p>
      ) : (
        <p className="text-sm text-muted-foreground">No image yet. The site shows the CB monogram.</p>
      )}
      {portrait ? (
        <TextField name={"founder.portrait.alt" as FieldPath<HomeSnapshot>} label="Alt text" max={200} />
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
          Choose image
        </Button>
        {portrait ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setValue(name, null, { shouldDirty: true })}>
            Remove
          </Button>
        ) : null}
      </div>
      <MediaPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onSelect={(asset) => setValue(name, { mediaId: asset.id, alt: asset.alt }, { shouldDirty: true })}
      />
    </FieldSet>
  );
}

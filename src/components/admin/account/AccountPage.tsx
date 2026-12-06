import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { clearAvatar, prepareAvatarUpload, saveAvatar, updateProfileName } from "@/functions/profile";
import { profileQuery } from "./queries";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/avif"];

function initials(name: string, email: string) {
  return (name || email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function AccountPage() {
  const queryClient = useQueryClient();
  const profile = useQuery(profileQuery());
  const data = profile.data;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["admin", "profile"] });
    await queryClient.invalidateQueries({ queryKey: ["admin", "session"] });
  }

  if (profile.isError) {
    return <LoadError title="Account didn't load" onRetry={() => void profile.refetch()} retrying={profile.isRefetching} />;
  }
  if (profile.isPending && !data) {
    return (
      <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6">
      <PageHeader title="Account" description="Your photo, name and the email this login uses." />
      <ProfileSection
        name={data.name}
        email={data.email}
        image={data.image}
        isOwner={data.isOwner}
        onName={async (name) => {
          const result = await updateProfileName({ data: { name } });
          if (!result.ok) {
            toast.error(result.message);
            return false;
          }
          toast.success("Name saved");
          await refresh();
          return true;
        }}
        onUploaded={refresh}
      />
      <div id="notifications" className="scroll-mt-16">
        <Frame spacing="sm">
          <FrameHeader>
            <FrameTitle>Notifications</FrameTitle>
            <FrameDescription>Email that comes to this account.</FrameDescription>
          </FrameHeader>
          <FramePanel>
            <ul className="flex flex-col gap-3 text-sm">
              <li>Sign-in codes always come to {data.email}.</li>
              <li>When you host a discovery call, new bookings, changes, cancellations and reminders come here too.</li>
            </ul>
          </FramePanel>
        </Frame>
      </div>
    </div>
  );
}

function ProfileSection({
  name,
  email,
  image,
  isOwner,
  onName,
  onUploaded,
}: {
  name: string;
  email: string;
  image: string | null;
  isOwner: boolean;
  onName: (name: string) => Promise<boolean>;
  onUploaded: () => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setValue(name), [name]);

  async function upload(file: File) {
    if (!ACCEPT.includes(file.type) || file.size > MAX_BYTES) {
      toast.error("Use a JPEG, PNG, WebP or AVIF under 5 MB.");
      return;
    }
    setUploading(true);
    try {
      const signed = await prepareAvatarUpload();
      if (!signed.ok) {
        toast.error(signed.message);
        return;
      }
      const body = new FormData();
      for (const [key, field] of Object.entries(signed.fields)) body.append(key, field);
      body.append("file", file);
      const response = await fetch(signed.uploadUrl, { method: "POST", body });
      if (!response.ok) {
        toast.error("The photo couldn't be stored. Try a smaller image.");
        return;
      }
      const saved = await saveAvatar({ data: { publicId: signed.publicId } });
      if (!saved.ok) {
        toast.error(saved.message);
        return;
      }
      toast.success("Photo saved");
      await onUploaded();
    } catch {
      toast.error("Upload failed. Try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove() {
    setUploading(true);
    try {
      const result = await clearAvatar();
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Photo removed");
      await onUploaded();
    } catch {
      toast.error("Couldn't remove the photo. Try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <SettingsSection
      title="Profile"
      description={isOwner ? "Owner of this workspace." : "Your details in this workspace."}
      dirty={value !== name}
      saving={saving}
      onReset={() => {
        setValue(name);
        setError("");
      }}
      onSave={() => {
        setSaving(true);
        setError("");
        void onName(value).then((ok) => {
          setSaving(false);
          if (!ok) setError("Couldn't save. Check the name and try again.");
        });
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar size="lg">
            {image ? <AvatarImage src={image} alt="" /> : null}
            <AvatarFallback>{initials(name, email)}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-medium">Photo</span>
            <p className="text-xs text-muted-foreground">Shown on the sidebar. JPEG, PNG, WebP or AVIF, up to 5 MB.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? "Uploading…" : image ? "Change photo" : "Upload photo"}
          </Button>
          {image ? (
            <Button type="button" variant="ghost" size="sm" disabled={uploading} onClick={() => void remove()}>
              Remove
            </Button>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT.join(",")}
            className="sr-only"
            aria-label="Upload photo"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
            }}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <Label htmlFor="account-name">Name</Label>
        <div className="flex w-full min-w-0 flex-col gap-2 sm:w-64 sm:shrink-0">
          <Input id="account-name" value={value} onChange={(event) => setValue(event.target.value)} />
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">Email</span>
          <p className="text-xs text-muted-foreground">Sign-in codes come to this address.</p>
        </div>
        <p className="min-w-0 truncate text-sm sm:max-w-64 sm:text-right">{email}</p>
      </div>
    </SettingsSection>
  );
}

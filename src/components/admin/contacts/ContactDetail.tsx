import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { BackLink } from "@/components/admin/BackLink";
import { StatusBadge } from "@/components/admin/bookings/status";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { PageColumn } from "@/components/admin/kit/PageColumn";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { eraseContact, updateContact } from "@/functions/contacts";
import { formatDateTime } from "@/lib/date-format";
import { contactQuery } from "./queries";

const ZONE = "Europe/London";

export function ContactDetail({ contactId }: { contactId: string }) {
  const queryClient = useQueryClient();
  const contact = useQuery(contactQuery(contactId));
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [teamSize, setTeamSize] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const loaded = contact.data;

  useEffect(() => {
    if (!loaded) return;
    setName(loaded.name);
    setCompany(loaded.company);
    setRole(loaded.role);
    setTeamSize(loaded.teamSize);
  }, [loaded]);

  if (contact.isPending) {
    return (
      <PageColumn>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-48" />
        <Skeleton className="h-24" />
      </PageColumn>
    );
  }
  if (contact.isError) {
    return (
      <PageColumn>
        <LoadError title="We couldn't load this contact." onRetry={() => void contact.refetch()} retrying={contact.isRefetching} />
      </PageColumn>
    );
  }
  if (!loaded) {
    return (
      <PageColumn>
        <EmptyState
          title="Contact not found"
          description="They may have been removed."
          action={<BackLink to="/admin/contacts" />}
        />
      </PageColumn>
    );
  }
  const dirty = name !== loaded.name || company !== loaded.company || role !== loaded.role || teamSize !== loaded.teamSize;

  return (
    <PageColumn>
      <PageHeader
        title={loaded.name}
        description={loaded.company ? `${loaded.email} · ${loaded.company}` : loaded.email}
      />
      <SettingsSection
        title="Details"
        description="Name, company and role for this person."
        dirty={dirty}
        saving={saving}
        readOnly={!loaded.canUpdate || loaded.erased}
        readOnlyReason={loaded.erased ? "This contact has been erased." : "You can view this contact but not change it."}
        onSave={() => {
          setSaving(true);
          void updateContact({ data: { id: contactId, name, company, role, teamSize } }).then(async (result) => {
            setSaving(false);
            if (!result.ok) {
              toast.error(result.message);
              return;
            }
            toast.success("Contact saved");
            await queryClient.invalidateQueries({ queryKey: ["admin", "contacts"] });
          });
        }}
        onReset={() => {
          setName(loaded.name);
          setCompany(loaded.company);
          setRole(loaded.role);
          setTeamSize(loaded.teamSize);
        }}
      >
        <DetailRow id="contact-name" label="Name" value={name} onChange={setName} />
        <DetailRow id="contact-company" label="Company" value={company} onChange={setCompany} />
        <DetailRow id="contact-role" label="Role" value={role} onChange={setRole} />
        <DetailRow id="contact-team" label="Team size" value={teamSize} onChange={setTeamSize} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-medium">Email</span>
            <p className="text-xs text-muted-foreground">This stays as it is.</p>
          </div>
          <p className="min-w-0 truncate text-sm sm:max-w-64 sm:text-right">{loaded.email}</p>
        </div>
      </SettingsSection>
      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Bookings</FrameTitle>
          <FrameDescription>
            {loaded.bookings.length === 0 ? "No discovery calls yet." : "Open a booking to see the full record."}
          </FrameDescription>
        </FrameHeader>
        <FramePanel>
          {loaded.bookings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bookings yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {loaded.bookings.map((booking) => (
                <li key={booking.id}>
                  <Link
                    to="/admin/bookings/$bookingId"
                    params={{ bookingId: booking.id }}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm font-medium">{booking.reference}</span>
                      <span className="text-xs text-muted-foreground">{formatDateTime(booking.startAt, ZONE)}</span>
                    </span>
                    <StatusBadge status={booking.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </FramePanel>
      </Frame>
      {loaded.canErase && !loaded.erased ? (
        <Frame spacing="sm">
          <FrameHeader>
            <FrameTitle>Privacy</FrameTitle>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Erasing removes their name, email, company and answers. Booking times and statuses stay for reporting.
            </p>
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setConfirm(true)}>
              Erase contact
            </Button>
          </FramePanel>
        </Frame>
      ) : null}
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title="Erase this contact?"
        description="Their personal details and answers are removed. The booking rows stay, shown as Erased contact."
        confirmLabel="Erase contact"
        destructive
        onConfirm={async () => {
          const result = await eraseContact({ data: { id: contactId } });
          if (!result.ok) {
            toast.error(result.message);
            return false;
          }
          toast.success("Contact erased");
          await queryClient.invalidateQueries({ queryKey: ["admin", "contacts"] });
          return true;
        }}
      />
    </PageColumn>
  );
}

function DetailRow({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <Label htmlFor={id}>{label}</Label>
      <div className="w-full min-w-0 sm:w-64 sm:shrink-0">
        <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} />
      </div>
    </div>
  );
}

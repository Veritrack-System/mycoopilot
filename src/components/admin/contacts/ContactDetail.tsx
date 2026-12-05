import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { BackLink } from "@/components/admin/BackLink";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

  if (contact.isError) {
    return <LoadError title="Contact didn't load" onRetry={() => void contact.refetch()} retrying={contact.isRefetching} />;
  }
  if (contact.data === null) {
    return (
      <EmptyState
        title="Contact not found"
        description="They may have been removed."
        action={<BackLink to="/admin/contacts" />}
      />
    );
  }
  if (!loaded) return null;
  const dirty = name !== loaded.name || company !== loaded.company || role !== loaded.role || teamSize !== loaded.teamSize;

  return (
    <div className="flex max-w-3xl min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-xl font-semibold tracking-tight">{loaded.name}</h1>
        <p className="text-sm text-muted-foreground">
          {loaded.email}
          {loaded.company ? ` · ${loaded.company}` : ""}
        </p>
      </div>
      <SettingsSection
        title="Details"
        description="Email stays as it is. It's how we know this is the same person."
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
        <Field id="contact-name" label="Name" value={name} onChange={setName} />
        <Field id="contact-company" label="Company" value={company} onChange={setCompany} />
        <Field id="contact-role" label="Role" value={role} onChange={setRole} />
        <Field id="contact-team" label="Team size" value={teamSize} onChange={setTeamSize} />
      </SettingsSection>
      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Bookings</FrameTitle>
        </FrameHeader>
        <FramePanel>
          {loaded.bookings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bookings yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {loaded.bookings.map((booking) => (
                <li key={booking.id}>
                  <Link to="/admin/bookings/$bookingId" params={{ bookingId: booking.id }} className="text-sm font-medium">
                    {booking.reference}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(booking.startAt, ZONE)} · {booking.status}
                  </p>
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
    </div>
  );
}

function Field({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

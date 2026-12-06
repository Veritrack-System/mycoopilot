import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { AdminUser } from "@/functions/admin-context";
import { ADMIN_NAV } from "./nav";
import { isDarkTheme, setDarkTheme } from "./theme";

export function CommandPalette({ admin }: { admin: AdminUser }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const pages = ADMIN_NAV.filter((item) => admin.permissions.includes(item.permission));

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(to: (typeof ADMIN_NAV)[number]["to"]) {
    setOpen(false);
    void navigate({ to });
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => setOpen(true)}>
        Search
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Jump to a page or action.">
        <CommandInput placeholder="Jump to a page or action" />
        <CommandList>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Pages">
            {pages.map((item) => (
              <CommandItem key={item.to} value={item.label} onSelect={() => go(item.to)}>
                <item.icon aria-hidden="true" />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Actions">
            {admin.permissions.includes("team.invite") ? (
              <CommandItem value="Invite member" onSelect={() => go("/admin/team")}>
                Invite member
              </CommandItem>
            ) : null}
            {admin.permissions.includes("roles.manage") ? (
              <CommandItem value="New role" onSelect={() => go("/admin/roles")}>
                New role
              </CommandItem>
            ) : null}
            {admin.permissions.includes("bookings.export") ? (
              <CommandItem value="Export bookings" onSelect={() => go("/admin/bookings")}>
                Export bookings
              </CommandItem>
            ) : null}
            <CommandItem
              value="Account settings"
              onSelect={() => {
                setOpen(false);
                void navigate({ to: "/admin/account" });
              }}
            >
              Account settings
            </CommandItem>
            <CommandItem
              value="Notifications"
              onSelect={() => {
                setOpen(false);
                void navigate({ to: "/admin/account", hash: "notifications" });
              }}
            >
              Notifications
            </CommandItem>
            <CommandItem
              value="Switch theme"
              onSelect={() => {
                setDarkTheme(!isDarkTheme());
                setOpen(false);
              }}
            >
              Switch theme
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}

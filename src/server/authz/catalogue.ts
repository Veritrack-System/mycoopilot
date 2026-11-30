/**
 * Application-owned permission catalogue.
 * Role names never appear here. Authorization checks use these keys only.
 */
export const PERMISSIONS = {
  "overview.read": {
    module: "Overview",
    label: "View overview",
    description: "See the workspace home for modules this member can access.",
    risk: "low",
  },
  "bookings.read": {
    module: "Bookings",
    label: "View bookings",
    description: "See discovery calls, answers and the booking timeline.",
    risk: "low",
  },
  "bookings.update": {
    module: "Bookings",
    label: "Update bookings",
    description: "Add notes, mark an outcome, and resolve bookings that need review.",
    risk: "low",
    requires: ["bookings.read"],
  },
  "bookings.cancel": {
    module: "Bookings",
    label: "Cancel bookings",
    description: "Cancel a discovery call and notify the attendee.",
    risk: "medium",
    requires: ["bookings.read"],
  },
  "bookings.reschedule": {
    module: "Bookings",
    label: "Reschedule bookings",
    description: "Move a discovery call to another open time.",
    risk: "medium",
    requires: ["bookings.read"],
  },
  "bookings.export": {
    module: "Bookings",
    label: "Export bookings",
    description: "Download booking records.",
    risk: "medium",
    requires: ["bookings.read"],
  },
  "availability.manage": {
    module: "Availability",
    label: "Manage availability",
    description: "Edit working hours, date overrides and the live slot preview.",
    risk: "medium",
  },
  "event_types.manage": {
    module: "Availability",
    label: "Manage event types",
    description: "Edit duration, buffers, notice, horizon, caps, reminders and intake questions.",
    risk: "medium",
  },
  "contacts.read": {
    module: "Contacts",
    label: "View contacts",
    description: "See people who have booked or written in.",
    risk: "low",
  },
  "contacts.update": {
    module: "Contacts",
    label: "Update contacts",
    description: "Edit contact details.",
    risk: "medium",
    requires: ["contacts.read"],
  },
  "contacts.delete": {
    module: "Contacts",
    label: "Delete contacts",
    description: "Erase a contact and anonymise their bookings.",
    risk: "high",
    requires: ["contacts.read"],
  },
  "contacts.export": {
    module: "Contacts",
    label: "Export contacts",
    description: "Download contact records.",
    risk: "high",
    requires: ["contacts.read"],
  },
  "analytics.read": {
    module: "Analytics",
    label: "View analytics",
    description: "See traffic, engagement and the booking funnel.",
    risk: "low",
  },
  "analytics.export": {
    module: "Analytics",
    label: "Export analytics",
    description: "Download the current analytics view.",
    risk: "medium",
    requires: ["analytics.read"],
  },
  "analytics.settings.manage": {
    module: "Analytics",
    label: "Manage analytics settings",
    description: "Change the analytics property, retention and tracking switch.",
    risk: "medium",
    requires: ["analytics.read"],
  },
  "content.read": {
    module: "Content",
    label: "View content",
    description: "Open drafts and revision history.",
    risk: "low",
  },
  "content.edit": {
    module: "Content",
    label: "Edit content",
    description: "Change a draft and submit it for approval.",
    risk: "medium",
    requires: ["content.read"],
  },
  "content.review": {
    module: "Content",
    label: "Review content",
    description: "Approve or reject a submitted revision.",
    risk: "medium",
    requires: ["content.read"],
  },
  "content.publish": {
    module: "Content",
    label: "Publish content",
    description: "Make an approved revision live.",
    risk: "medium",
    requires: ["content.read"],
  },
  "content.rollback": {
    module: "Content",
    label: "Roll back content",
    description: "Republish an earlier revision.",
    risk: "medium",
    requires: ["content.read"],
  },
  "media.read": {
    module: "Media",
    label: "View media",
    description: "See the media library.",
    risk: "low",
  },
  "media.upload": {
    module: "Media",
    label: "Upload media",
    description: "Add and update media files.",
    risk: "medium",
    requires: ["media.read"],
  },
  "media.delete": {
    module: "Media",
    label: "Delete media",
    description: "Remove a media file that is not in use.",
    risk: "medium",
    requires: ["media.read"],
  },
  "team.read": {
    module: "Team",
    label: "View team",
    description: "See members and invitations.",
    risk: "low",
  },
  "team.invite": {
    module: "Team",
    label: "Invite members",
    description: "Invite, resend and revoke invitations.",
    risk: "medium",
    requires: ["team.read"],
  },
  "team.manage": {
    module: "Team",
    label: "Manage members",
    description: "Disable a member and revoke their sessions.",
    risk: "high",
    requires: ["team.read"],
  },
  "roles.read": {
    module: "Roles",
    label: "View roles",
    description: "See roles and the permission matrix.",
    risk: "low",
  },
  "roles.manage": {
    module: "Roles",
    label: "Manage roles",
    description: "Create, edit and delete roles.",
    risk: "high",
    requires: ["roles.read"],
  },
  "roles.assign": {
    module: "Roles",
    label: "Assign roles",
    description: "Choose which roles a member has.",
    risk: "high",
    requires: ["roles.read", "team.read"],
  },
  "integrations.read": {
    module: "Integrations",
    label: "View integrations",
    description: "See whether calendar and email are connected.",
    risk: "low",
  },
  "integrations.manage": {
    module: "Integrations",
    label: "Manage integrations",
    description: "Connect Google Calendar, choose calendars and send a test email.",
    risk: "high",
    requires: ["integrations.read"],
  },
  "settings.read": {
    module: "Settings",
    label: "View settings",
    description: "See organisation settings.",
    risk: "low",
  },
  "settings.update": {
    module: "Settings",
    label: "Update settings",
    description: "Change organisation settings and retry a dead job.",
    risk: "medium",
    requires: ["settings.read"],
  },
  "privacy.manage": {
    module: "Settings",
    label: "Manage privacy",
    description: "Change the privacy notice and analytics retention.",
    risk: "high",
    requires: ["settings.read"],
  },
  "audit.read": {
    module: "Audit",
    label: "View audit log",
    description: "Read the workspace audit log.",
    risk: "medium",
  },
} as const satisfies Record<
  string,
  {
    module: string;
    label: string;
    description: string;
    risk: "low" | "medium" | "high";
    requires?: readonly string[];
  }
>;

export type PermissionKey = keyof typeof PERMISSIONS;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

const permissionSet = new Set<string>(PERMISSION_KEYS);

export function isPermissionKey(value: string): value is PermissionKey {
  return permissionSet.has(value);
}

/** Adds declared dependencies. Unknown keys are dropped. */
export function expandPermissions(keys: readonly string[]): PermissionKey[] {
  const selected = new Set<PermissionKey>();
  const visit = (key: string) => {
    if (!isPermissionKey(key) || selected.has(key)) return;
    selected.add(key);
    const entry = PERMISSIONS[key] as { requires?: readonly string[] };
    for (const dependency of entry.requires ?? []) visit(dependency);
  };
  for (const key of keys) visit(key);
  return PERMISSION_KEYS.filter((key) => selected.has(key));
}

export type RoleTemplate = {
  name: string;
  description: string;
  permissions: PermissionKey[];
};

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    name: "Editor",
    description: "Edits and publishes the website.",
    permissions: expandPermissions(
      PERMISSION_KEYS.filter((key) => key.startsWith("content.") || key.startsWith("media.")),
    ),
  },
  {
    name: "Operator",
    description: "Runs discovery calls and keeps the calendar up to date.",
    permissions: expandPermissions([
      ...PERMISSION_KEYS.filter((key) => key.startsWith("bookings.")),
      "availability.manage",
      "contacts.read",
      "contacts.update",
    ]),
  },
  {
    name: "Analyst",
    description: "Reads the overview and analytics.",
    permissions: expandPermissions(["overview.read", "analytics.read"]),
  },
];

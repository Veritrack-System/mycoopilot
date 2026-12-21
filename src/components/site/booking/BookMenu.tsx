import { useEffect } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";

type Option = { value: string; label: string };

let lockTicket = 0;

function holdMenuLock() {
  lockTicket += 1;
  document.documentElement.setAttribute("data-cp-menu", "");
}

function releaseMenuLock(ticket: number) {
  if (ticket !== lockTicket) return;
  if (document.body.hasAttribute("data-scroll-locked")) {
    window.setTimeout(() => releaseMenuLock(ticket), 40);
    return;
  }
  document.documentElement.removeAttribute("data-cp-menu");
}

/**
 * Booking menu. Same light list for team size and time zone.
 * Opening it must not shift the page: the scroll lock is cancelled while it is open.
 */
export function BookMenu({
  id,
  name,
  value,
  onValueChange,
  options,
  emptyValue,
}: {
  id: string;
  name?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly Option[];
  emptyValue?: string;
}) {
  useEffect(() => {
    return () => document.documentElement.removeAttribute("data-cp-menu");
  }, []);

  return (
    <SelectPrimitive.Root
      value={value}
      onValueChange={onValueChange}
      onOpenChange={(open) => {
        if (open) {
          holdMenuLock();
          return;
        }
        const ticket = lockTicket;
        window.setTimeout(() => releaseMenuLock(ticket), 40);
      }}
    >
      {name ? <input type="hidden" name={name} value={value === emptyValue ? "" : value} /> : null}
      <SelectPrimitive.Trigger id={id} className="cp-book__pick">
        {/* The label is rendered directly, so the box is never blank: Radix only fills an empty
            Value after the menu mounts in the browser (Draft 2 review: "blank until opened"). */}
        <SelectPrimitive.Value>
          {options.find((option) => option.value === value)?.label ?? value}
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon className="cp-book__pick-icon">
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          className="cp-book__pick-menu"
          position="popper"
          align="start"
          sideOffset={6}
          collisionPadding={12}
        >
          <SelectPrimitive.Viewport className="cp-book__pick-list">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                className="cp-book__pick-item"
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="cp-book__pick-check">
                  <Check size={16} strokeWidth={1.75} aria-hidden />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

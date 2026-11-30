import { createServerFn } from "@tanstack/react-start";

export const loadConnectPage = createServerFn({ method: "GET" }).handler(async () => {
  const { getRequestHeaders } = await import("@tanstack/react-start/server");
  const { loadHostCalendar, localConnectAllowed } = await import(
    "@/server/modules/scheduling/google-connect"
  );
  if (!localConnectAllowed(getRequestHeaders().get("host"))) {
    return { allowed: false as const, connected: false, email: null };
  }
  const calendar = await loadHostCalendar();
  return { allowed: true as const, ...calendar };
});

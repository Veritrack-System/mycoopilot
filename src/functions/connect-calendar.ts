import { createServerFn } from "@tanstack/react-start";

export const loadConnectPage = createServerFn({ method: "GET" }).handler(async () => {
  const { getRequestHeaders } = await import("@tanstack/react-start/server");
  const { DiscoveryNotReady, loadHostCalendar, localConnectAllowed } = await import(
    "@/server/modules/scheduling/google-connect"
  );
  if (!localConnectAllowed(getRequestHeaders().get("host"))) {
    return { allowed: false as const, ready: false as const, connected: false, email: null };
  }
  try {
    const calendar = await loadHostCalendar();
    return { allowed: true as const, ready: true as const, ...calendar };
  } catch (error) {
    if (error instanceof DiscoveryNotReady) {
      return { allowed: true as const, ready: false as const, connected: false, email: null };
    }
    throw error;
  }
});

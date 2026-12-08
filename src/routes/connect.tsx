import { createFileRoute } from "@tanstack/react-router";

import { SiteHeader } from "@/components/site/SiteHeader";
import { loadConnectPage } from "@/functions/connect-calendar";

const ERRORS: Record<string, string> = {
  setup: "Google is not configured in the environment yet.",
  denied: "Google access was cancelled. The calendar is still not connected.",
  state: "That connect attempt expired. Start it again.",
  scopes: "Calendar access was not granted. Tick the calendar permission and try again.",
  token: "Google did not finish the connection. Remove COOPilot from the Google account's third-party access, then try again.",
  missing: "The discovery call isn't set up in this database yet, so there is no host calendar to connect.",
};

export const Route = createFileRoute("/connect")({
  validateSearch: (search: Record<string, unknown>) => {
    const error = typeof search["error"] === "string" ? search["error"] : undefined;
    const connected = search["connected"] === "1" || search["connected"] === 1 ? "1" : undefined;
    const confirmed =
      typeof search["confirmed"] === "string" || typeof search["confirmed"] === "number"
        ? String(search["confirmed"])
        : undefined;
    return {
      ...(error ? { error } : {}),
      ...(connected ? { connected } : {}),
      ...(confirmed ? { confirmed } : {}),
    };
  },
  loader: () => loadConnectPage(),
  head: () => ({
    meta: [
      { title: "Connect the host calendar | COOPilot" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConnectPage,
});

function ConnectPage() {
  const calendar = Route.useLoaderData();
  const search = Route.useSearch();
  const error = search.error ? (ERRORS[search.error] ?? ERRORS["token"]) : undefined;
  const justConnected = search.connected === "1";
  const confirmed = Number(search.confirmed ?? "0");

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="cp-book">
        <div className="cp-container">
          <article className="cp-book__card">
            <p className="cp-book__eyebrow">Host calendar</p>
            <h1>Connect Google Calendar</h1>
            {calendar.allowed && calendar.ready ? (
              <LocalConnect calendar={calendar} error={error} justConnected={justConnected} confirmed={confirmed} />
            ) : calendar.allowed ? (
              <p className="cp-book__lead">{ERRORS["missing"]}</p>
            ) : (
              <p className="cp-book__lead">
                The host calendar is connected from the admin Integrations screen after sign-in. This
                address cannot start that connection.
              </p>
            )}
          </article>
        </div>
      </main>
    </>
  );
}

function LocalConnect({
  calendar,
  error,
  justConnected,
  confirmed,
}: {
  calendar: { connected: boolean; email: string | null };
  error: string | undefined;
  justConnected: boolean;
  confirmed: number;
}) {
  return (
    <>
      <p className="cp-book__lead">
        This page is only for setup on this computer. On the deployed site, the same Google
        connection is started from the admin Integrations screen after sign-in.
      </p>
      {error ? <p className="cp-book__error">{error}</p> : null}
      {calendar.connected ? (
        <p className="cp-book__note">
          Connected as {calendar.email}. New bookings can now be written to that calendar.
          {justConnected && confirmed > 0
            ? ` ${confirmed} waiting ${confirmed === 1 ? "invitation was" : "invitations were"} created. Open the booking link again to see the Meet link.`
            : ""}
        </p>
      ) : (
        <p className="cp-book__note">No host calendar is connected yet.</p>
      )}
      <p className="cp-book__note">
        <a className="cp-btn cp-btn--on-light" href="/api/integrations/google/start">
          {calendar.connected ? "Reconnect Google Calendar" : "Connect Google Calendar"}
        </a>
      </p>
    </>
  );
}

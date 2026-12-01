import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      appearance?: "always" | "execute" | "interaction-only";
      action?: string;
    },
  ) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<void> | undefined;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = undefined;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export const TURNSTILE_SITE_KEY: string | undefined = import.meta.env["VITE_TURNSTILE_SITE_KEY"] || undefined;

export type TurnstileHandle = { reset: () => void };

/**
 * Cloudflare Turnstile, loaded only when the details step opens. It stays invisible unless
 * Cloudflare needs the visitor to interact. Renders nothing when no site key is configured.
 */
export const Turnstile = forwardRef<TurnstileHandle, { onToken: (token: string) => void }>(
  function Turnstile({ onToken }, ref) {
    const container = useRef<HTMLDivElement>(null);
    const widget = useRef<string | undefined>(undefined);
    const callback = useRef(onToken);
    callback.current = onToken;

    useImperativeHandle(ref, () => ({
      reset: () => {
        callback.current("");
        if (widget.current) window.turnstile?.reset(widget.current);
      },
    }));

    useEffect(() => {
      if (!TURNSTILE_SITE_KEY) return;
      let cancelled = false;
      void loadScript()
        .then(() => {
          if (cancelled || !container.current || !window.turnstile) return;
          widget.current = window.turnstile.render(container.current, {
            sitekey: TURNSTILE_SITE_KEY as string,
            appearance: "interaction-only",
            action: "booking",
            callback: (token) => callback.current(token),
            "expired-callback": () => callback.current(""),
            "error-callback": () => callback.current(""),
          });
        })
        .catch(() => callback.current(""));
      return () => {
        cancelled = true;
        if (widget.current) window.turnstile?.remove(widget.current);
        widget.current = undefined;
      };
    }, []);

    if (!TURNSTILE_SITE_KEY) return null;
    return <div ref={container} className="cp-book__turnstile" />;
  },
);

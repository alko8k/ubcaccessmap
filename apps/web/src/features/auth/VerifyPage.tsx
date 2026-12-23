import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CircleAlert, CircleCheck, LoaderCircle, LogIn } from "lucide-react";
import { ApiError } from "../../api/client.ts";
import { useAuth } from "../../lib/auth.tsx";
import { useDocumentTitle } from "../../lib/useDocumentTitle.ts";

type Status = "ready" | "working" | "done" | "rejected";

/*
 * The link works once, so it is only used when someone presses the button.
 * Mail scanners such as Safe Links open links before the student does, and
 * signing in on page load would let them use it up.
 */
export function VerifyPage() {
  const [params] = useSearchParams();
  const { verify } = useAuth();
  const token = params.get("token");
  const [status, setStatus] = useState<Status>("ready");
  const [error, setError] = useState<string | null>(null);
  // State updates too late to stop the second click of a double click.
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement | null>(null);
  useDocumentTitle("Sign in");

  // The button goes away once there's a result, so move focus to the result.
  useEffect(() => {
    if (status === "done" || status === "rejected") {
      heading.current?.focus();
    }
  }, [status]);

  async function signIn(currentToken: string) {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setStatus("working");
    setError(null);
    try {
      await verify(currentToken);
      setStatus("done");
    } catch (caught) {
      if (caught instanceof ApiError && (caught.status === 400 || caught.status === 401)) {
        setError(caught.message);
        setStatus("rejected");
      } else {
        // Offline or a server problem: the link itself may still be good.
        setError("Couldn’t sign you in just now. Check your connection and try again.");
        setStatus("ready");
      }
    } finally {
      busy.current = false;
    }
  }

  if (status === "done") {
    return (
      <main className="page status-page">
        <CircleCheck aria-hidden="true" size={36} className="status-icon status-icon--ok" />
        <h1 ref={heading} tabIndex={-1}>
          You’re signed in
        </h1>
        <p>Your UBC email is verified, so you can vote on washrooms now.</p>
        <Link to="/" className="btn btn--primary">
          Back to the map
        </Link>
      </main>
    );
  }

  if (!token || status === "rejected") {
    return (
      <main className="page status-page">
        <CircleAlert aria-hidden="true" size={36} className="status-icon status-icon--error" />
        <h1 ref={heading} tabIndex={-1}>
          That link didn’t work
        </h1>
        <p role="alert">{error ?? "That sign-in link is missing a token."}</p>
        <p className="hint">Links work once and expire after 15 minutes.</p>
        <Link to="/?signin=1" className="btn btn--primary">
          Send a new link
        </Link>
      </main>
    );
  }

  const working = status === "working";
  return (
    <main className="page status-page">
      <LogIn aria-hidden="true" size={36} className="status-icon" />
      <h1>Finish signing in</h1>
      <p>Press the button to sign in to UBC Access Map in this browser.</p>
      {error && <p role="alert">{error}</p>}
      {/* aria-disabled rather than disabled, which would drop keyboard focus. */}
      <button
        type="button"
        className="btn btn--primary"
        aria-disabled={working}
        onClick={() => void signIn(token)}
      >
        {working && <LoaderCircle aria-hidden="true" size={18} className="spin" />}
        {working ? "Signing you in…" : "Sign me in"}
      </button>
    </main>
  );
}

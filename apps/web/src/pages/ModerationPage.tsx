import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchReports, fetchSubmissions, updateReport } from "../api/client.ts";
import { Link } from "react-router-dom";
import { EditWashroomForm } from "../features/moderation/EditWashroomForm.tsx";
import { SubmissionCard } from "../features/moderation/SubmissionCard.tsx";
import { useAuth } from "../lib/auth.tsx";
import { useDocumentTitle } from "../lib/useDocumentTitle.ts";

const reportTypeLabels: Record<string, string> = {
  incorrect_access: "Accessibility fact is wrong",
  closed: "Closed or unavailable",
  directions: "Directions need an update",
  other: "Something else",
};

export function ModerationPage() {
  const { user } = useAuth();
  useDocumentTitle("Moderation");
  const reportsQuery = useQuery({
    queryKey: ["reports"],
    queryFn: fetchReports,
    enabled: user?.role === "ADMIN",
  });

  const submissionsQuery = useQuery({
    queryKey: ["submissions"],
    queryFn: fetchSubmissions,
    enabled: user?.role === "ADMIN",
  });

  if (!user) {
    return (
      <main className="page">
        <h1>Moderation</h1>
        <p>Sign in with an admin UBC email to review reports and new washrooms.</p>
        <Link to="/?signin=1" className="btn btn--primary">
          Sign in
        </Link>
      </main>
    );
  }

  if (user.role !== "ADMIN") {
    return (
      <main className="page">
        <h1>Moderation</h1>
        <p>Your verified account does not have moderator access.</p>
      </main>
    );
  }

  return (
    <main className="page">
      <h1>Moderation</h1>
      <h2>New washrooms</h2>
      {submissionsQuery.isLoading && <p>Loading new washrooms…</p>}
      {submissionsQuery.isError && (
        <p role="alert">Couldn’t load new washrooms. Refresh to try again.</p>
      )}
      {submissionsQuery.data?.submissions.length === 0 && (
        <p className="empty-note">Nothing yet. Washrooms that users add will show up here.</p>
      )}
      <ul className="report-list">
        {submissionsQuery.data?.submissions.map((submission) => (
          <SubmissionCard key={submission.id} submission={submission} />
        ))}
      </ul>

      <h2 className="page-section">Reports</h2>
      {reportsQuery.isLoading && <p>Loading reports…</p>}
      {reportsQuery.isError && <p role="alert">Couldn’t load reports. Refresh to try again.</p>}
      {reportsQuery.data?.reports.length === 0 && (
        <p className="empty-note">No reports yet. Corrections from users will show up here.</p>
      )}
      <ul className="report-list">
        {reportsQuery.data?.reports.map((report) => (
          <ReportCard key={report.id} report={report} />
        ))}
      </ul>
    </main>
  );
}

type Report = Awaited<ReturnType<typeof fetchReports>>["reports"][number];

function ReportCard({ report }: { report: Report }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const moderate = useMutation({
    mutationFn: (status: "reviewed" | "dismissed") => updateReport(report.id, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  function closeForm() {
    setEditing(false);
    editButtonRef.current?.focus();
  }

  return (
    <li className="card report-card">
      <div className="report-head">
        <strong>
          {report.buildingName}: {report.washroomName}
        </strong>
        <span className={`badge badge--${report.status}`}>{report.status}</span>
      </div>
      <p className="report-type">{reportTypeLabels[report.type] ?? report.type}</p>
      <p>{report.message}</p>
      <div className="dialog-actions">
        <button
          type="button"
          ref={editButtonRef}
          className="btn"
          aria-expanded={editing}
          onClick={() => {
            setSaved(false);
            setEditing(!editing);
          }}
        >
          Edit washroom
        </button>
        {report.status === "open" && !editing && (
          <>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={moderate.isPending}
              onClick={() => moderate.mutate("dismissed")}
            >
              Dismiss
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={moderate.isPending}
              onClick={() => moderate.mutate("reviewed")}
            >
              Mark reviewed
            </button>
          </>
        )}
      </div>
      {moderate.isError && (
        <p role="alert" className="notice notice--error">
          {moderate.error.message || "Couldn’t update that report. Try again."}
        </p>
      )}
      {saved && (
        <p role="status" className="notice notice--success">
          Saved. The map shows the correction now.
        </p>
      )}
      {editing && (
        <EditWashroomForm
          washroomId={report.washroomId}
          reportId={report.status === "open" ? report.id : undefined}
          reportedOn={report.createdAt.slice(0, 10)}
          onCancel={closeForm}
          onSaved={() => {
            closeForm();
            setSaved(true);
          }}
        />
      )}
    </li>
  );
}

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Submission } from "@ubc-access-map/shared";
import { reviewSubmission } from "../../api/client.ts";
import { factNames, type FactKey } from "../../lib/facts.ts";
import { factLabel, genderLabel } from "../../lib/filters.ts";
import { EditWashroomForm } from "./EditWashroomForm.tsx";

export function SubmissionCard({ submission }: { submission: Submission }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const facts = Object.entries(submission.facts);
  const others = submission.existingWashrooms.filter(({ id }) => id !== submission.washroomId);

  const review = useMutation({
    mutationFn: (decision: "approve" | "reject") => reviewSubmission(submission.id, decision),
    // Also after an error: the likely one is that another admin got here first.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["submissions"] }),
        queryClient.invalidateQueries({ queryKey: ["map"] }),
      ]),
  });

  function closeForm() {
    setEditing(false);
    editButtonRef.current?.focus();
  }

  return (
    <li className="card report-card">
      <div className="report-head">
        <strong>
          {submission.buildingName}: {submission.name}
        </strong>
        <span className={`badge badge--${submission.status}`}>{submission.status}</span>
      </div>
      <p className="report-type">
        Floor {submission.floor} · {genderLabel(submission.genderType)}
        {submission.hours && ` · ${submission.hours}`}
      </p>
      <p>{submission.directions}</p>
      <p>
        {facts.length > 0
          ? `Confirmed by the submitter: ${facts
              .map(([key, value]) => `${factNames[key as FactKey]}: ${factLabel(value)}`)
              .join(", ")}. Everything else stays unknown.`
          : "No accessibility facts confirmed. All of them stay unknown."}
      </p>
      {others.length > 0 && (
        <p className="hint">
          Already mapped here: {others.map(({ name, floor }) => `${name} (floor ${floor})`).join(", ")}
        </p>
      )}
      {submission.status === "pending" && (
        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn--ghost"
            disabled={review.isPending}
            onClick={() => review.mutate("reject")}
          >
            Reject
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={review.isPending}
            onClick={() => review.mutate("approve")}
          >
            Approve and publish
          </button>
        </div>
      )}
      {submission.washroomId && (
        <div className="dialog-actions">
          <button
            type="button"
            ref={editButtonRef}
            className="btn"
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            Edit washroom
          </button>
        </div>
      )}
      {review.isError && (
        <p role="alert" className="notice notice--error">
          {review.error.message || "Couldn’t save that decision. Try again."}
        </p>
      )}
      {review.isSuccess && (
        <p role="status" className="notice notice--success">
          {review.variables === "approve"
            ? "Published as a community report, not verified."
            : "Rejected. It was never public."}
        </p>
      )}
      {editing && submission.washroomId && (
        <EditWashroomForm
          washroomId={submission.washroomId}
          reportedOn={submission.createdAt.slice(0, 10)}
          onCancel={closeForm}
          onSaved={closeForm}
        />
      )}
    </li>
  );
}

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EditWashroomInput, WashroomDetail } from "@ubc-access-map/shared";
import { editWashroom, fetchWashroom } from "../../api/client.ts";
import { factLabel } from "../../lib/filters.ts";
import { FactFields, type FactValues } from "../washrooms/FactFields.tsx";

type Props = {
  washroomId: string;
  /** The open report this answers, which saving marks reviewed. */
  reportId?: string;
  /** When the information came in, as the default date for reported facts. */
  reportedOn: string;
  onSaved: () => void;
  onCancel: () => void;
};

export function EditWashroomForm(props: Props) {
  const { washroomId } = props;
  // Always refetched, so an edit never starts from values that have changed.
  const washroomQuery = useQuery({
    queryKey: ["washroom", washroomId, "edit"],
    queryFn: () => fetchWashroom(washroomId),
    gcTime: 0,
    staleTime: Infinity,
  });

  if (washroomQuery.isError) {
    return (
      <p role="alert" className="notice notice--error">
        Couldn’t load that washroom. Close this and try again.
      </p>
    );
  }
  if (!washroomQuery.data) {
    return <p>Loading washroom…</p>;
  }
  return <LoadedForm {...props} washroom={washroomQuery.data} />;
}

type Basis = "reported" | "verified";

function defaultSource(basis: Basis, date: string) {
  const month = new Date(date || Date.now()).toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return basis === "verified"
    ? `Checked on site, ${month}`
    : `Community report, ${month} — not yet verified on site`;
}

function LoadedForm({
  reportId,
  reportedOn,
  washroom,
  onSaved,
  onCancel,
}: Props & { washroom: WashroomDetail }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement | null>(null);

  const [name, setName] = useState(washroom.name);
  const [floor, setFloor] = useState(washroom.floor);
  const [directions, setDirections] = useState(washroom.directions);
  const [hours, setHours] = useState(washroom.hours ?? "");
  const [values, setValues] = useState<FactValues>({});
  const [basis, setBasis] = useState<Basis>("reported");
  const [date, setDate] = useState(reportedOn);
  const [confidence, setConfidence] = useState<"low" | "medium" | "high">("medium");
  // Follows the other answers until the moderator writes their own.
  const [ownSource, setOwnSource] = useState<string | null>(null);
  const source = ownSource ?? defaultSource(basis, date);

  const edit: EditWashroomInput = {
    ...(name.trim() !== washroom.name && { name }),
    ...(floor.trim() !== washroom.floor && { floor }),
    ...(directions.trim() !== washroom.directions && { directions }),
    ...(hours.trim() !== (washroom.hours ?? "") && { hours }),
    ...(Object.keys(values).length > 0 && {
      facts: { values, source, basis, date, confidence },
    }),
  };
  const changed = Object.keys(edit).length > 0;

  const save = useMutation({
    mutationFn: () => editWashroom(washroom.id, { ...edit, reportId }),
    onSuccess: async () => {
      await Promise.all(
        [["washroom", washroom.id], ["map"], ["reports"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      onSaved();
    },
  });

  useEffect(() => {
    formRef.current?.focus();
  }, []);

  function changeBasis(next: Basis) {
    setBasis(next);
    if (next === "reported") {
      setDate(reportedOn);
      if (confidence === "high") {
        setConfidence("medium");
      }
    } else {
      // Nobody knows the check's date but the moderator, so don't suggest one.
      setDate("");
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form
      ref={formRef}
      className="washroom-form"
      aria-label={`Edit ${washroom.name}`}
      tabIndex={-1}
      onSubmit={onSubmit}
    >
      <fieldset>
        <legend>Washroom</legend>
        <div className="field-grid">
          <label className="field">
            <span>Name</span>
            <input
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Floor</span>
            <input
              required
              maxLength={20}
              value={floor}
              onChange={(event) => setFloor(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Hours (optional)</span>
            <input
              maxLength={120}
              value={hours}
              onChange={(event) => setHours(event.target.value)}
            />
          </label>
        </div>
        <label className="field">
          <span>Directions</span>
          <textarea
            maxLength={800}
            value={directions}
            onChange={(event) => setDirections(event.target.value)}
          />
        </label>
      </fieldset>

      <fieldset>
        <legend>Accessibility facts</legend>
        <p className="hint">
          Change only what you have a source for. Choose the same value again to update its source
          and date.
        </p>
        <FactFields
          values={values}
          onChange={setValues}
          allowUnknown
          emptyLabel={(key) =>
            `Keep: ${factLabel(washroom.attributes.find((fact) => fact.key === key)?.value ?? "unknown")}`
          }
        />
      </fieldset>

      {edit.facts && (
        <fieldset>
          <legend>Where the changed facts come from</legend>
          <div className="field-grid">
            <label className="field">
              <span>How is this known?</span>
              <select
                value={basis}
                onChange={(event) => changeBasis(event.target.value as Basis)}
              >
                <option value="reported">Reported, not checked on site</option>
                <option value="verified">Checked on site</option>
              </select>
            </label>
            <label className="field">
              <span>{basis === "verified" ? "Date checked" : "Date reported"}</span>
              <input
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Confidence</span>
              <select
                value={confidence}
                onChange={(event) => setConfidence(event.target.value as typeof confidence)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                {basis === "verified" && <option value="high">High</option>}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Source, shown to everyone</span>
            <input
              required
              minLength={3}
              maxLength={200}
              value={source}
              onChange={(event) => setOwnSource(event.target.value)}
            />
          </label>
        </fieldset>
      )}

      {save.isError && (
        <p role="alert" className="notice notice--error">
          {save.error.message || "Couldn’t save that. Try again."}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={!changed || save.isPending}>
          {save.isPending
            ? "Saving…"
            : reportId
              ? "Save and mark reviewed"
              : "Save"}
        </button>
      </div>
    </form>
  );
}

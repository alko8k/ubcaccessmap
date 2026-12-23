import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { GENDER_TYPES, type CreateSubmissionInput } from "@ubc-access-map/shared";
import { createSubmission } from "../../api/client.ts";
import { genderLabel } from "../../lib/filters.ts";
import { FactFields, type FactValues } from "./FactFields.tsx";

type Props = {
  building: { id: string; name: string };
  open: boolean;
  onClose: () => void;
};

const blank = { name: "", floor: "", directions: "", genderType: "", hours: "" };

/**
 * Suggests a washroom that isn't on the map yet. An admin reviews it first.
 *
 * What's typed survives closing the dialog, and clicking outside doesn't close
 * it, so a stray click or Escape can't lose a half-filled form.
 */
export function AddWashroomDialog({ building, open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const doneRef = useRef<HTMLButtonElement | null>(null);
  const [fields, setFields] = useState(blank);
  const [facts, setFacts] = useState<FactValues>({});

  const submit = useMutation({
    mutationFn: () =>
      createSubmission(building.id, { ...fields, facts } as CreateSubmissionInput),
    onSuccess: () => {
      setFields(blank);
      setFacts({});
    },
  });
  const { isSuccess, reset } = submit;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog?.open) {
      dialog?.showModal();
    } else if (!open && dialog?.open) {
      dialog.close();
    }
  }, [open]);

  // The submit button is gone once this succeeds, so move focus somewhere real.
  useEffect(() => {
    if (isSuccess) {
      doneRef.current?.focus();
    }
  }, [isSuccess]);

  function close() {
    onClose();
    if (isSuccess) {
      reset();
    }
  }

  function field(key: keyof typeof blank) {
    return {
      value: fields[key],
      onChange: (event: { target: { value: string } }) =>
        setFields({ ...fields, [key]: event.target.value }),
    };
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit.mutate();
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog dialog--wide"
      aria-labelledby="add-washroom-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="dialog-body">
        <h2 id="add-washroom-title">Add a washroom in {building.name}</h2>
        {isSuccess ? (
          <>
            <p role="status" className="dialog-lede">
              Thanks. An admin will review it before it appears on the map.
            </p>
            <div className="dialog-actions">
              <button type="button" ref={doneRef} className="btn btn--primary" onClick={close}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="dialog-lede">
              Tell us what you saw. An admin reviews it before it appears on the map.
            </p>
            <form className="washroom-form" onSubmit={onSubmit}>
              <div className="field-grid">
                <label className="field">
                  <span>Name</span>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="Level 2, near the café"
                    {...field("name")}
                  />
                </label>
                <label className="field">
                  <span>Floor</span>
                  <input required maxLength={20} placeholder="2, B or Ground" {...field("floor")} />
                </label>
                <label className="field">
                  <span>Type</span>
                  <select required {...field("genderType")}>
                    <option value="">Choose one</option>
                    {GENDER_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {genderLabel(type)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Hours (optional)</span>
                  <input maxLength={120} {...field("hours")} />
                </label>
              </div>
              <label className="field">
                <span>How to get there</span>
                <textarea
                  required
                  minLength={8}
                  maxLength={800}
                  placeholder="Which entrance, which way to turn, what it’s next to."
                  {...field("directions")}
                />
              </label>
              <fieldset>
                <legend>Accessibility facts</legend>
                <p className="hint">
                  Answer only what you saw yourself. A wrong answer can send someone to a washroom
                  they can’t use, so leave the rest on “I don’t know”.
                </p>
                <FactFields values={facts} onChange={setFacts} emptyLabel={() => "I don’t know"} />
              </fieldset>
              {submit.isError && (
                <p role="alert" className="notice notice--error">
                  {submit.error.message || "Couldn’t send that. Try again."}
                </p>
              )}
              <div className="dialog-actions">
                <button type="button" className="btn btn--ghost" onClick={close}>
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary" disabled={submit.isPending}>
                  {submit.isPending ? "Sending…" : "Send for review"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </dialog>
  );
}

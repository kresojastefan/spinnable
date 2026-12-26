"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "./Icons";

/** A bin button that asks before deleting. `onDelete` resolves to what went wrong, or "". */
export function ConfirmDelete({ label, title, children, disabled, onDelete }: {
  label: string;
  title: string;
  children: React.ReactNode;
  disabled?: boolean;
  onDelete: () => Promise<string>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    const problem = await onDelete();
    setBusy(false);
    setError(problem);
    if (!problem) dialog.current?.close();
  }

  return (
    <>
      <button type="button" className="button icon-only" aria-label={label} title={label} disabled={disabled} onClick={() => { setError(""); dialog.current?.showModal(); }}><Icon name="trash" /></button>
      <dialog ref={dialog} className="dialog" aria-labelledby={id}>
        <h2 id={id}>{title}</h2>
        <p>{children}</p>
        <p className="error" role="alert">{error}</p>
        <footer>
          <button type="button" className="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="button danger" disabled={busy} onClick={confirm}>{busy ? "Deleting…" : label}</button>
        </footer>
      </dialog>
    </>
  );
}

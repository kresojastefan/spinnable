"use client";

import { useState } from "react";
import { MAX_PROJECT } from "@/lib/types";
import { Icon } from "./Icons";

const NEW = "\n"; // can't clash, since project names are a single line

/** Pick a project, none, or name a new one. */
export function ProjectField({ id, value, projects, onChange, label = "Project" }: {
  id: string;
  value: string;
  projects: string[];
  onChange: (value: string) => void;
  label?: string;
}) {
  const [naming, setNaming] = useState(false);
  return (
    <>
      <label htmlFor={id}>{label}</label>
      {naming ? (
        <span className="naming">
          <input id={id} value={value} maxLength={MAX_PROJECT} placeholder="New project's name" autoComplete="off" autoFocus onChange={(event) => onChange(event.target.value)} />
          <button type="button" className="button icon-only" aria-label="Back to the list of projects" onClick={() => { setNaming(false); onChange(""); }}><Icon name="close" /></button>
        </span>
      ) : (
        <select id={id} value={value} onChange={(event) => {
          const picked = event.target.value;
          setNaming(picked === NEW);
          onChange(picked === NEW ? "" : picked);
        }}>
          <option value="">No project</option>
          {projects.map((name) => <option key={name} value={name}>{name}</option>)}
          <option value={NEW}>New project…</option>
        </select>
      )}
    </>
  );
}

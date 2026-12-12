"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createSchoolStream } from "@/app/actions/school-streams";

const errors: Record<string, string> = {
  invalid_input: "Enter a valid stream code and name.",
  forbidden: "Your school membership does not permit stream management.",
  school_unavailable: "This school is no longer active.",
  stream_code_exists: "That stream code is already in use at this school.",
  stream_create_failed: "The stream could not be created. No success was recorded; your entries are preserved."
};

export function CreateSchoolStreamForm({ schoolId }: { schoolId: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = Boolean(code.trim() || name.trim());

  useEffect(() => {
    if (!dirty || pending) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, pending]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await createSchoolStream(formData);
        if (result.ok) {
          setCode("");
          setName("");
          setSaved(true);
          router.push("/workspace/schools/" + schoolId + "/streams?result=created");
          router.refresh();
          return;
        }
        setError(errors[result.code] ?? "The stream could not be created. Your entries are preserved.");
      } catch {
        setError(errors.stream_create_failed);
      }
    });
  }

  return (
    <form className="workspace-form" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="schoolId" value={schoolId} />
      <label htmlFor="streamCode">Stream code</label>
      <input id="streamCode" name="code" value={code} onChange={event => { setSaved(false); setError(""); setCode(event.currentTarget.value); }} required minLength={1} maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9_-]*" placeholder="e.g. G7E" autoComplete="off" disabled={pending} />
      <p className="field-hint">Use a short identifier such as G7E, G7W or 8N.</p>
      <label htmlFor="streamName">Stream name</label>
      <input id="streamName" name="name" value={name} onChange={event => { setSaved(false); setError(""); setName(event.currentTarget.value); }} required minLength={2} maxLength={80} placeholder="e.g. Grade 7 East" disabled={pending} />
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <button className="primary-button" type="submit" disabled={pending}>{pending ? "Adding stream…" : "Add stream"}</button>
    </form>
  );
}

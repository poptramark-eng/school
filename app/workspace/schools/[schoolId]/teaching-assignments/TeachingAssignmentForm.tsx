"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createSchoolTeacherAssignment } from "@/app/actions/school-teaching-assignments";

type Teacher = { membershipId: string; name: string; email: string | null };
type Area = { id: string; code: string; name: string };
type Grade = { id: string; label: string; areas: Area[] };
type Assessment = { id: string; title: string; grades: Grade[] };
type Stream = { id: string; name: string; code: string };

const errors: Record<string, string> = {
  invalid_input: "Choose a teacher, assessment learning area and valid class stream.",
  forbidden: "Your account does not have permission to manage teaching assignments at this school.",
  teacher_unavailable: "The selected teacher is no longer active at this school. Refresh the list and choose an active teacher.",
  learning_area_unavailable: "The selected learning area is no longer available to this school.",
  stream_unavailable: "The selected class stream is no longer active. Refresh the list and choose an active stream.",
  already_assigned: "This teacher already has the selected learning-area and class-stream assignment.",
  assignment_failed: "The teaching assignment could not be saved. Your selections are preserved; try again."
};

export function TeachingAssignmentForm({ schoolId, teachers, assessments, streams }: {
  schoolId: string; teachers: Teacher[]; assessments: Assessment[]; streams: Stream[];
}) {
  const router = useRouter();
  const [membershipId, setMembershipId] = useState("");
  const [areaId, setAreaId] = useState("");
  const [schoolStreamId, setSchoolStreamId] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const dirty = Boolean(membershipId || areaId || schoolStreamId);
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
        const result = await createSchoolTeacherAssignment(formData);
        if (result.ok) {
          setMembershipId("");
          setAreaId("");
          setSchoolStreamId("");
          router.push("/workspace/schools/" + schoolId + "/teaching-assignments?result=assigned");
          return;
        }
        setError(errors[result.code] ?? "The assignment could not be saved (" + result.code.replaceAll("_", " ") + "). Your selections are preserved.");
      } catch {
        setError(errors.assignment_failed);
      }
    });
  }

  return (
    <>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <form className="workspace-form" onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="schoolId" value={schoolId} />
        <label htmlFor="membershipId">Teacher</label>
        <select id="membershipId" name="membershipId" value={membershipId} onChange={event => setMembershipId(event.currentTarget.value)} required disabled={pending}>
          <option value="">Select a teacher</option>
          {teachers.map(teacher => <option key={teacher.membershipId} value={teacher.membershipId}>{teacher.name}{teacher.email ? " · " + teacher.email : ""}</option>)}
        </select>
        <label htmlFor="areaId">Assessment learning area</label>
        <select id="areaId" name="areaId" value={areaId} onChange={event => setAreaId(event.currentTarget.value)} required disabled={pending}>
          <option value="">Select a learning area</option>
          {assessments.map(assessment => assessment.grades.map(grade => (
            <optgroup key={assessment.id + ":" + grade.id} label={assessment.title + " · " + grade.label}>
              {grade.areas.map(area => <option key={area.id} value={area.id}>{area.code} — {area.name}</option>)}
            </optgroup>
          )))}
        </select>
        <label htmlFor="schoolStreamId">Class stream</label>
        <select id="schoolStreamId" name="schoolStreamId" value={schoolStreamId} onChange={event => setSchoolStreamId(event.currentTarget.value)} disabled={pending}>
          <option value="">All streams</option>
          {streams.map(stream => <option key={stream.id} value={stream.id}>{stream.name} ({stream.code})</option>)}
        </select>
        <p className="field-hint">A teacher can receive multiple learning-area assignments. A stream-specific assignment takes effect only for candidates in that stream.</p>
        <button className="primary-button" type="submit" disabled={pending}>{pending ? "Saving assignment…" : "Save teaching assignment"}</button>
      </form>
    </>
  );
}

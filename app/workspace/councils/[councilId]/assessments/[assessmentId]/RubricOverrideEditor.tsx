"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createAssessmentRubricOverride } from "@/app/actions/assessment-rubrics";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";

type Criterion = {
  clientId: string;
  code: string;
  title: string;
  description: string;
  strand: string;
  subStrand: string;
  learningOutcome: string;
};
type Level = { clientId: string; code: string; label: string };
type DescriptorMap = Record<string, string>;
type NumericBand = { clientId: string; code: string; label: string; lowerBound: string; upperBound: string };

export type RubricCatalogueOption = {
  id: string;
  title: string;
  curriculumVersion: string;
  version: number;
  provenance: string;
  sourceTitle: string;
  sourceUrl: string;
  sourcePage: string | null;
  criteria: Array<{ code: string; title: string; description: string; strand: string | null; subStrand: string | null; learningOutcome: string | null; displayOrder: number }>;
  performanceLevels: Array<{ code: string; label: string; displayOrder: number }>;
  descriptors: Array<{ criterionCode: string; performanceLevelCode: string; descriptor: string }>;
  numericBands: Array<{ code: string; label: string; lowerBound: string; upperBound: string | null; displayOrder: number }>;
};

type Props = {
  councilId: string;
  assessmentId: string;
  assessmentLearningAreaId: string;
  gradeLabel: string;
  learningAreaName: string;
  maxMark: string;
  catalogue: RubricCatalogueOption[];
};

const emptyCriterion = (clientId: string): Criterion => ({
  clientId, code: "", title: "", description: "", strand: "", subStrand: "", learningOutcome: ""
});
const emptyLevel = (clientId: string): Level => ({ clientId, code: "", label: "" });
const emptyBand = (clientId: string): NumericBand => ({
  clientId, code: "", label: "", lowerBound: "", upperBound: ""
});

function fromCatalogue(source: RubricCatalogueOption | undefined) {
  if (!source) {
    return {
      title: "",
      criteria: [emptyCriterion("criterion-0")],
      levels: [emptyLevel("level-0")],
      descriptors: {} as DescriptorMap,
      bands: [] as NumericBand[]
    };
  }

  const criteria = source.criteria.map((item, index) => ({
    clientId: `criterion-${index}`,
    code: item.code,
    title: item.title,
    description: item.description,
    strand: item.strand ?? "",
    subStrand: item.subStrand ?? "",
    learningOutcome: item.learningOutcome ?? ""
  }));
  const levels = source.performanceLevels.map((item, index) => ({
    clientId: `level-${index}`,
    code: item.code,
    label: item.label
  }));
  const descriptors: DescriptorMap = {};
  source.descriptors.forEach((item) => {
    const criterion = criteria.find((entry) => entry.code === item.criterionCode);
    const level = levels.find((entry) => entry.code === item.performanceLevelCode);
    if (criterion && level) descriptors[`${criterion.clientId}:${level.clientId}`] = item.descriptor;
  });

  return {
    title: source.title,
    criteria,
    levels,
    descriptors,
    bands: source.numericBands.map((item, index) => ({
      clientId: `band-${index}`,
      code: item.code,
      label: item.label,
      lowerBound: item.lowerBound,
      upperBound: item.upperBound ?? ""
    }))
  };
}

export function RubricOverrideEditor(props: Props) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const firstSource = props.catalogue[0];
  const [sourceId, setSourceId] = useState(firstSource?.id ?? "");
  const initial = fromCatalogue(firstSource);
  const [title, setTitle] = useState(initial.title);
  const [reason, setReason] = useState("");
  const [criteria, setCriteria] = useState<Criterion[]>(initial.criteria);
  const [levels, setLevels] = useState<Level[]>(initial.levels);
  const [descriptors, setDescriptors] = useState<DescriptorMap>(initial.descriptors);
  const [bands, setBands] = useState<NumericBand[]>(initial.bands);
  const dirty = !saved && (sourceId !== (firstSource?.id ?? "") || title !== initial.title || reason.length > 0 ||
    JSON.stringify(criteria) !== JSON.stringify(initial.criteria) ||
    JSON.stringify(levels) !== JSON.stringify(initial.levels) ||
    JSON.stringify(descriptors) !== JSON.stringify(initial.descriptors) ||
    JSON.stringify(bands) !== JSON.stringify(initial.bands));

  useUnsavedChangesGuard(dirty, pending, {
    guardOtherFormSubmissions: true,
    ignoreFormSelector: ".assessment-rubric-override-form-" + props.assessmentLearningAreaId,
    message: "You have unsaved rubric changes. Leave this page and discard them?"
  });

  const changeSource = (id: string) => {
    setSourceId(id);
    setError("");
    setSaved(false);
    const next = fromCatalogue(props.catalogue.find((item) => item.id === id));
    setTitle(next.title);
    setCriteria(next.criteria);
    setLevels(next.levels);
    setDescriptors(next.descriptors);
    setBands(next.bands);
  };

  const updateCriterion = (index: number, key: keyof Criterion, value: string) =>
    setCriteria((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  const updateLevel = (index: number, key: keyof Level, value: string) =>
    setLevels((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  const updateBand = (index: number, key: keyof NumericBand, value: string) =>
    setBands((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  const fieldId = (section: string, index: number, field: string) =>
    `rubric-${props.assessmentLearningAreaId}-${section}-${index}-${field}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await createAssessmentRubricOverride(formData);
        if (result.ok) {
          setSaved(true);
          router.push("/workspace/councils/" + props.councilId + "/assessments/" + props.assessmentId + "?saved=rubric");
          return;
        }
        setError(result.code);
      } catch {
        setError("rubric_save_failed");
      }
    });
  }

  return (
    <details className="admin-form-wrap">
      <summary className="secondary-button">Create council override</summary>
      <div className="admin-form-wrap">
        <p className="form-help">A council override creates a new immutable rubric version for this draft learning area. It never edits the official curriculum source or changes marks already recorded.</p>
        <form className={"admin-form assessment-rubric-override-form assessment-rubric-override-form-" + props.assessmentLearningAreaId} onSubmit={submit} aria-busy={pending}>
          <input type="hidden" name="councilId" value={props.councilId} />
          <input type="hidden" name="assessmentId" value={props.assessmentId} />
          <input type="hidden" name="assessmentLearningAreaId" value={props.assessmentLearningAreaId} />
          <input type="hidden" name="baseCurriculumRubricVersionId" value={sourceId} />

          <fieldset className="rubric-editor-controls" disabled={pending}>
          <legend>Rubric details</legend>
          <p className="field-hint">{props.gradeLabel} · {props.learningAreaName} · maximum mark {props.maxMark}</p>
          {props.catalogue.length ? (
            <>
              <label htmlFor={`rubric-source-${props.assessmentLearningAreaId}`}>Base rubric</label>
              <select id={`rubric-source-${props.assessmentLearningAreaId}`} value={sourceId} onChange={(event) => changeSource(event.target.value)}>
                <option value="">Start a council-defined rubric from scratch</option>
                {props.catalogue.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.curriculumVersion} v{item.version}</option>)}
              </select>
            </>
          ) : <p className="field-hint">No verified current curriculum default is loaded. You can define a council rubric from scratch; it will be labelled as a council override, not an official curriculum rubric.</p>}

          <label htmlFor={`rubric-title-${props.assessmentLearningAreaId}`}>Rubric title</label>
          <input id={`rubric-title-${props.assessmentLearningAreaId}`} name="rubricTitle" value={title} onChange={(event) => setTitle(event.target.value)} minLength={2} maxLength={120} required />

          <div className="section-heading"><h4>Assessment criteria</h4><p>{criteria.length} criteria</p></div>
          {criteria.map((item, index) => (
            <fieldset className="admin-form-wrap" key={item.clientId}>
              <legend>Criterion {index + 1}</legend>
              <label htmlFor={fieldId("criterion", index, "code")}>Code</label><input id={fieldId("criterion", index, "code")} name="criterionCode" value={item.code} onChange={(event) => updateCriterion(index, "code", event.target.value.toUpperCase())} maxLength={32} required />
              <label htmlFor={fieldId("criterion", index, "title")}>Title</label><input id={fieldId("criterion", index, "title")} name="criterionTitle" value={item.title} onChange={(event) => updateCriterion(index, "title", event.target.value)} maxLength={120} required />
              <label htmlFor={fieldId("criterion", index, "description")}>Description</label><textarea id={fieldId("criterion", index, "description")} name="criterionDescription" value={item.description} onChange={(event) => updateCriterion(index, "description", event.target.value)} maxLength={2000} rows={2} required />
              <label htmlFor={fieldId("criterion", index, "strand")}>Strand (optional)</label><input id={fieldId("criterion", index, "strand")} name="criterionStrand" value={item.strand} onChange={(event) => updateCriterion(index, "strand", event.target.value)} maxLength={160} />
              <label htmlFor={fieldId("criterion", index, "substrand")}>Sub-strand (optional)</label><input id={fieldId("criterion", index, "substrand")} name="criterionSubStrand" value={item.subStrand} onChange={(event) => updateCriterion(index, "subStrand", event.target.value)} maxLength={160} />
              <label htmlFor={fieldId("criterion", index, "outcome")}>Learning outcome (optional)</label><textarea id={fieldId("criterion", index, "outcome")} name="criterionLearningOutcome" value={item.learningOutcome} onChange={(event) => updateCriterion(index, "learningOutcome", event.target.value)} maxLength={1000} rows={2} />
              <button className="text-button" type="button" disabled={criteria.length <= 1} onClick={() => setCriteria((current) => current.filter((entry) => entry.clientId !== item.clientId))}>Remove criterion</button>
            </fieldset>
          ))}
          <button className="secondary-button" type="button" disabled={criteria.length >= 40} onClick={() => setCriteria((current) => [...current, emptyCriterion(crypto.randomUUID())])}>Add criterion</button>

          <div className="section-heading"><h4>Performance levels</h4><p>{levels.length} levels</p></div>
          {levels.map((item, index) => (
            <fieldset className="admin-form-wrap" key={item.clientId}>
              <legend>Performance level {index + 1}</legend>
              <label htmlFor={fieldId("level", index, "code")}>Code</label><input id={fieldId("level", index, "code")} name="performanceLevelCode" value={item.code} onChange={(event) => updateLevel(index, "code", event.target.value.toUpperCase())} maxLength={32} required />
              <label htmlFor={fieldId("level", index, "label")}>Label</label><input id={fieldId("level", index, "label")} name="performanceLevelLabel" value={item.label} onChange={(event) => updateLevel(index, "label", event.target.value)} maxLength={100} required />
              <button className="text-button" type="button" disabled={levels.length <= 1} onClick={() => setLevels((current) => current.filter((entry) => entry.clientId !== item.clientId))}>Remove performance level</button>
            </fieldset>
          ))}
          <button className="secondary-button" type="button" disabled={levels.length >= 12} onClick={() => setLevels((current) => [...current, emptyLevel(crypto.randomUUID())])}>Add performance level</button>

          <div className="section-heading"><h4>Performance descriptors</h4><p>One description for each criterion and level</p></div>
          {criteria.map((criterion, criterionIndex) => (
            <fieldset className="admin-form-wrap" key={criterion.clientId}>
              <legend>{criterion.title || `Criterion ${criterionIndex + 1}`}</legend>
              {levels.map((level, levelIndex) => {
                const descriptorKey = `${criterion.clientId}:${level.clientId}`;
                const descriptorId = `rubric-${props.assessmentLearningAreaId}-descriptor-${criterion.clientId}-${level.clientId}`;
                return (
                  <div key={level.clientId}>
                    <label htmlFor={descriptorId}>{level.label || `Level ${levelIndex + 1}`}</label>
                    <input type="hidden" name="descriptorCriterionCode" value={criterion.code} />
                    <input type="hidden" name="descriptorPerformanceLevelCode" value={level.code} />
                    <textarea id={descriptorId} name="descriptorText" value={descriptors[descriptorKey] ?? ""} onChange={(event) => setDescriptors((current) => ({ ...current, [descriptorKey]: event.target.value }))} rows={2} maxLength={2000} required />
                  </div>
                );
              })}
            </fieldset>
          ))}

          <div className="section-heading"><h4>Numeric bands (optional)</h4><p>Only add bands when the rubric defines numeric conversion</p></div>
          {bands.map((item, index) => (
            <fieldset className="admin-form-wrap" key={item.clientId}>
              <legend>Numeric band {index + 1}</legend>
              <label htmlFor={fieldId("band", index, "code")}>Code</label><input id={fieldId("band", index, "code")} name="numericBandCode" value={item.code} onChange={(event) => updateBand(index, "code", event.target.value.toUpperCase())} maxLength={32} required />
              <label htmlFor={fieldId("band", index, "label")}>Label</label><input id={fieldId("band", index, "label")} name="numericBandLabel" value={item.label} onChange={(event) => updateBand(index, "label", event.target.value)} maxLength={100} required />
              <label htmlFor={fieldId("band", index, "lower")}>Lower bound</label><input id={fieldId("band", index, "lower")} name="numericBandLower" type="number" step="0.001" min="0" max={props.maxMark} value={item.lowerBound} onChange={(event) => updateBand(index, "lowerBound", event.target.value)} required />
              <label htmlFor={fieldId("band", index, "upper")}>Upper bound (leave blank for open-ended)</label><input id={fieldId("band", index, "upper")} name="numericBandUpper" type="number" step="0.001" min="0" max={props.maxMark} value={item.upperBound} onChange={(event) => updateBand(index, "upperBound", event.target.value)} />
              <button className="text-button" type="button" onClick={() => setBands((current) => current.filter((entry) => entry.clientId !== item.clientId))}>Remove numeric band</button>
            </fieldset>
          ))}
          <button className="secondary-button" type="button" disabled={bands.length >= 20} onClick={() => setBands((current) => [...current, emptyBand(crypto.randomUUID())])}>Add numeric band</button>

          <label htmlFor={`rubric-reason-${props.assessmentLearningAreaId}`}>Reason for override</label>
          <textarea id={`rubric-reason-${props.assessmentLearningAreaId}`} name="reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={1000} rows={3} placeholder="Explain why the council needs to adapt or define this rubric." required />
          {error ? <p className="form-alert" role="alert">The rubric could not be saved ({error.replaceAll("_", " ")}). Your criteria, descriptors and numeric bands are preserved. Review the details and try again.</p> : null}
          <button className="primary-button" type="submit" disabled={pending}>{pending ? "Saving rubric…" : "Save immutable rubric override"}</button>
          </fieldset>
        </form>
      </div>
    </details>
  );
}

"use client";

import { useState } from "react";
import { createAssessmentRubricOverride } from "@/app/actions/assessment-rubrics";

type Criterion = {
  code: string;
  title: string;
  description: string;
  strand: string;
  subStrand: string;
  learningOutcome: string;
};
type Level = { code: string; label: string };
type DescriptorMap = Record<string, string>;
type NumericBand = { code: string; label: string; lowerBound: string; upperBound: string };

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

const emptyCriterion = (): Criterion => ({ code: "", title: "", description: "", strand: "", subStrand: "", learningOutcome: "" });
const emptyLevel = (): Level => ({ code: "", label: "" });
const emptyBand = (): NumericBand => ({ code: "", label: "", lowerBound: "", upperBound: "" });

function fromCatalogue(source: RubricCatalogueOption | undefined) {
  if (!source) {
    return {
      title: "",
      criteria: [emptyCriterion()],
      levels: [emptyLevel()],
      descriptors: {} as DescriptorMap,
      bands: [] as NumericBand[]
    };
  }
  const descriptors: DescriptorMap = {};
  source.descriptors.forEach((item) => {
    const criterionIndex = source.criteria.findIndex((criterion) => criterion.code === item.criterionCode);
    const levelIndex = source.performanceLevels.findIndex((level) => level.code === item.performanceLevelCode);
    if (criterionIndex >= 0 && levelIndex >= 0) descriptors[`${criterionIndex}:${levelIndex}`] = item.descriptor;
  });
  return {
    title: source.title,
    criteria: source.criteria.map((item) => ({
      code: item.code, title: item.title, description: item.description,
      strand: item.strand ?? "", subStrand: item.subStrand ?? "", learningOutcome: item.learningOutcome ?? ""
    })),
    levels: source.performanceLevels.map((item) => ({ code: item.code, label: item.label })),
    descriptors,
    bands: source.numericBands.map((item) => ({
      code: item.code, label: item.label, lowerBound: item.lowerBound, upperBound: item.upperBound ?? ""
    }))
  };
}

export function RubricOverrideEditor(props: Props) {
  const firstSource = props.catalogue[0];
  const [sourceId, setSourceId] = useState(firstSource?.id ?? "");
  const initial = fromCatalogue(firstSource);
  const [title, setTitle] = useState(initial.title);
  const [reason, setReason] = useState("");
  const [criteria, setCriteria] = useState<Criterion[]>(initial.criteria);
  const [levels, setLevels] = useState<Level[]>(initial.levels);
  const [descriptors, setDescriptors] = useState<DescriptorMap>(initial.descriptors);
  const [bands, setBands] = useState<NumericBand[]>(initial.bands);

  const changeSource = (id: string) => {
    setSourceId(id);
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

  return (
    <details className="admin-form-wrap">
      <summary className="secondary-button">Create council override</summary>
      <div className="admin-form-wrap">
        <p className="form-help">A council override creates a new immutable rubric version for this draft learning area. It never edits the official curriculum source or changes marks already recorded.</p>
        <form className="admin-form" action={createAssessmentRubricOverride}>
          <input type="hidden" name="councilId" value={props.councilId} />
          <input type="hidden" name="assessmentId" value={props.assessmentId} />
          <input type="hidden" name="assessmentLearningAreaId" value={props.assessmentLearningAreaId} />
          <input type="hidden" name="baseCurriculumRubricVersionId" value={sourceId} />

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
            <fieldset className="admin-form-wrap" key={index}>
              <legend>Criterion {index + 1}</legend>
              <label htmlFor={`criterion-code-${index}`}>Code</label><input id={`criterion-code-${index}`} name="criterionCode" value={item.code} onChange={(event) => updateCriterion(index, "code", event.target.value.toUpperCase())} maxLength={32} required />
              <label htmlFor={`criterion-title-${index}`}>Title</label><input id={`criterion-title-${index}`} name="criterionTitle" value={item.title} onChange={(event) => updateCriterion(index, "title", event.target.value)} maxLength={120} required />
              <label htmlFor={`criterion-description-${index}`}>Description</label><textarea id={`criterion-description-${index}`} name="criterionDescription" value={item.description} onChange={(event) => updateCriterion(index, "description", event.target.value)} maxLength={2000} rows={2} required />
              <label htmlFor={`criterion-strand-${index}`}>Strand (optional)</label><input id={`criterion-strand-${index}`} name="criterionStrand" value={item.strand} onChange={(event) => updateCriterion(index, "strand", event.target.value)} maxLength={160} />
              <label htmlFor={`criterion-substrand-${index}`}>Sub-strand (optional)</label><input id={`criterion-substrand-${index}`} name="criterionSubStrand" value={item.subStrand} onChange={(event) => updateCriterion(index, "subStrand", event.target.value)} maxLength={160} />
              <label htmlFor={`criterion-outcome-${index}`}>Learning outcome (optional)</label><textarea id={`criterion-outcome-${index}`} name="criterionLearningOutcome" value={item.learningOutcome} onChange={(event) => updateCriterion(index, "learningOutcome", event.target.value)} maxLength={1000} rows={2} />
              <button className="text-button" type="button" disabled={criteria.length <= 1} onClick={() => setCriteria((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove criterion</button>
            </fieldset>
          ))}
          <button className="secondary-button" type="button" disabled={criteria.length >= 40} onClick={() => setCriteria((current) => [...current, emptyCriterion()])}>Add criterion</button>

          <div className="section-heading"><h4>Performance levels</h4><p>{levels.length} levels</p></div>
          {levels.map((item, index) => (
            <fieldset className="admin-form-wrap" key={index}>
              <legend>Performance level {index + 1}</legend>
              <label htmlFor={`level-code-${index}`}>Code</label><input id={`level-code-${index}`} name="performanceLevelCode" value={item.code} onChange={(event) => updateLevel(index, "code", event.target.value.toUpperCase())} maxLength={32} required />
              <label htmlFor={`level-label-${index}`}>Label</label><input id={`level-label-${index}`} name="performanceLevelLabel" value={item.label} onChange={(event) => updateLevel(index, "label", event.target.value)} maxLength={100} required />
              <button className="text-button" type="button" disabled={levels.length <= 1} onClick={() => setLevels((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove performance level</button>
            </fieldset>
          ))}
          <button className="secondary-button" type="button" disabled={levels.length >= 12} onClick={() => setLevels((current) => [...current, emptyLevel()])}>Add performance level</button>

          <div className="section-heading"><h4>Performance descriptors</h4><p>One description for each criterion and level</p></div>
          {criteria.map((criterion, criterionIndex) => (
            <fieldset className="admin-form-wrap" key={criterionIndex}>
              <legend>{criterion.title || `Criterion ${criterionIndex + 1}`}</legend>
              {levels.map((level, levelIndex) => (
                <div key={levelIndex}>
                  <label htmlFor={`descriptor-${criterionIndex}-${levelIndex}`}>{level.label || `Level ${levelIndex + 1}`}</label>
                  <input type="hidden" name="descriptorCriterionCode" value={criterion.code} />
                  <input type="hidden" name="descriptorPerformanceLevelCode" value={level.code} />
                  <textarea id={`descriptor-${criterionIndex}-${levelIndex}`} name="descriptorText" value={descriptors[`${criterionIndex}:${levelIndex}`] ?? ""} onChange={(event) => setDescriptors((current) => ({ ...current, [`${criterionIndex}:${levelIndex}`]: event.target.value }))} rows={2} maxLength={2000} required />
                </div>
              ))}
            </fieldset>
          ))}

          <div className="section-heading"><h4>Numeric bands (optional)</h4><p>Only add bands when the rubric defines numeric conversion</p></div>
          {bands.map((item, index) => (
            <fieldset className="admin-form-wrap" key={index}>
              <legend>Numeric band {index + 1}</legend>
              <label htmlFor={`band-code-${index}`}>Code</label><input id={`band-code-${index}`} name="numericBandCode" value={item.code} onChange={(event) => updateBand(index, "code", event.target.value.toUpperCase())} maxLength={32} required />
              <label htmlFor={`band-label-${index}`}>Label</label><input id={`band-label-${index}`} name="numericBandLabel" value={item.label} onChange={(event) => updateBand(index, "label", event.target.value)} maxLength={100} required />
              <label htmlFor={`band-lower-${index}`}>Lower bound</label><input id={`band-lower-${index}`} name="numericBandLower" type="number" step="0.001" min="0" max={props.maxMark} value={item.lowerBound} onChange={(event) => updateBand(index, "lowerBound", event.target.value)} required />
              <label htmlFor={`band-upper-${index}`}>Upper bound (leave blank for open-ended)</label><input id={`band-upper-${index}`} name="numericBandUpper" type="number" step="0.001" min="0" max={props.maxMark} value={item.upperBound} onChange={(event) => updateBand(index, "upperBound", event.target.value)} />
              <button className="text-button" type="button" onClick={() => setBands((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove numeric band</button>
            </fieldset>
          ))}
          <button className="secondary-button" type="button" disabled={bands.length >= 20} onClick={() => setBands((current) => [...current, emptyBand()])}>Add numeric band</button>

          <label htmlFor={`rubric-reason-${props.assessmentLearningAreaId}`}>Reason for override</label>
          <textarea id={`rubric-reason-${props.assessmentLearningAreaId}`} name="reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={1000} rows={3} placeholder="Explain why the council needs to adapt or define this rubric." required />
          <button className="primary-button" type="submit">Save immutable rubric override</button>
        </form>
      </div>
    </details>
  );
}

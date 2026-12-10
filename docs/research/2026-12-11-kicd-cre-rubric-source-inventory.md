# KICD CRE curriculum rubric source inventory

**Reviewed:** 2026-12-11  
**Scope:** Softflix assessment platform, CRE learning area, Grades 1–9  
**Status:** Source discovery only; no KICD descriptor text imported  
**Rights status:** Permission to reproduce protected KICD content has not been evidenced. Treat full rubric tables as restricted pending written permission.

## Purpose and source policy

This inventory identifies the official KICD curriculum-design sources from which CRE assessment criteria and suggested rubrics may be referenced. It is not itself an approved rubric catalogue and does not establish that descriptor text may be copied into Softflix.

KICD's 2024 revised curriculum designs state that they include assessment rubrics. The Grade 7 CRE design explicitly states that all rights are reserved and reproduction requires prior written permission. The same rights notice appears in the Grade 8 and Grade 9 CRE designs. Until written permission or a suitable licence is confirmed:

- Store document metadata, stable official URLs, bibliographic identifiers, verification dates and cryptographic checksums only.
- Do not copy, paraphrase at scale, OCR, cache, or redistribute KICD rubric descriptor tables in the product.
- A council may author its own override from source material it is authorised to use; label it as a council override, not as a KICD-authored rubric.
- Keep curriculum descriptive rubrics separate from KNEC summative reporting levels and from numeric score conversion bands.

## Source inventory

| Grade coverage | Official source | Edition / bibliographic evidence | Discovery status | Content verification |
|---|---|---|---|---|
| Grades 1–3 | [KICD Lower Primary curriculum library](https://kicd.ac.ke/cbc-materials/lower-primary/) → CRE reader ([reader link](https://drive.google.com/file/d/1YSXfOr81O2bn5t0ILvqDYkz3GchE9M3i/preview)) | Combined Grade 1–3 CRE design; ISBN/revision not yet confirmed from accessible reader metadata | Official KICD page and CRE entry confirmed | Not yet inspected page-by-page; checksum not recorded |
| Grade 4 | [KICD Upper Primary curriculum library](https://kicd.ac.ke/cbc-materials/curriculum-designs/upper-primary-designs/) → Grade 4 → Christian Religious Education | Exact document revision, ISBN and direct reader URL still to be captured from KICD online reader | Official KICD catalogue lists Grade 4 CRE | Not yet inspected; checksum not recorded |
| Grade 5 | [CRE Grade 5 Design — Revised](https://kicd.ac.ke/wp-content/uploads/2024/10/CRE-GRADE-5-DESIGN-Revised.pdf) | Revised 2024 design; KICD foreword identifies the 2024 curriculum review and says assessment rubrics are included | Official PDF located | Rubric page ranges, ISBN and checksum not yet recorded |
| Grade 6 | [CRE Grade 6 Design — Revised](https://kicd.ac.ke/wp-content/uploads/2024/10/CRE-GRADE-6-DESIGN-Revised.pdf) | Revised 2024 design; KICD foreword says curriculum designs include assessment rubrics | Official revised PDF URL identified; an earlier April 2024 PDF is also indexed and must not be mistaken for the revised edition | Rubric page ranges, ISBN and checksum not yet recorded |
| Grade 7 | [CRE Grade 7 Design — Revised April 2024](https://kicd.ac.ke/wp-content/uploads/2024/06/CRE-Grade-7-Design-Formatted-April-2024.pdf) | First published 2022; revised 2024; ISBN 978-9914-43-927-4 | Official PDF and revision/ISBN confirmed | Rubric section exists; page ranges and checksum not yet recorded |
| Grade 8 | [CRE Grade 8 Design — Revised April 2024](https://kicd.ac.ke/wp-content/uploads/2024/06/CRE-Grade-8-Design-Formatted-April-2024.pdf) | First published 2023; revised 2024; ISBN 978-9914-43-807-9 | Official PDF and revision/ISBN confirmed | Suggested Assessment Rubric tables confirmed in extracted page 30 (PDF page 43); full rubric page inventory and checksum not yet recorded |
| Grade 9 | [CRE Grade 9 Design — Revised April 2024](https://kicd.ac.ke/wp-content/uploads/2024/06/CRE-Grade-9-Design-Formatted-April-2024.pdf) | First published 2023; revised 2024; ISBN and exact front-matter details still to be recorded | Official PDF located | Rubric sections need page-level inventory; checksum not yet recorded |

## Cross-grade findings

1. KICD's Lower Primary library groups CRE for Grades 1–3 in a single reader. Do not fabricate three separate grade documents or pretend the combined source has been independently verified for each grade.
2. KICD's Upper Primary library exposes Grade 4, Grade 5 and Grade 6 learning-area designs. Grade 5 and Grade 6 revised 2024 PDFs are discoverable directly; Grade 4's exact CRE reader URL and bibliographic details still need capture.
3. KICD's Junior School library lists CRE independently for Grades 7, 8 and 9. The revised 2024 PDFs are discoverable directly.
4. The curriculum designs contain multiple assessment rubrics associated with specific strands, sub-strands and indicators. They are not one undifferentiated grade-wide rubric.
5. A rubric selection for an assessment should be scoped to the curriculum indicators actually covered by that assessment. It must preserve the selected source criterion identifiers and descriptive provenance in the immutable assessment rubric snapshot.
6. KICD descriptive expectation levels must not be translated into percentages or marks unless an authoritative source explicitly defines that mapping.

## Proposed assessment rubric scope model

Use the existing versioned catalogue and immutable assessment-learning-area rubric snapshot. Avoid a parallel rubric subsystem.

For a future catalogue ingestion increment, each source criterion should retain:
- stable source criterion code (internal identifier, not a claim that KICD publishes one);
- strand and sub-strand labels;
- learning outcome / indicator reference;
- source document version, ISBN, page and source URL;
- criterion ordering;
- permission / licence provenance for any stored descriptor text.

When selecting a rubric for an assessment learning area:
- require one or more explicit criteria/indicators to be selected;
- permit selection across multiple strands and sub-strands;
- show the source scope before confirmation;
- snapshot only the selected authorised criteria and their descriptors, or store a complete source snapshot plus an explicit immutable selected-criterion list;
- preserve the exact source version and selected criterion identifiers;
- prevent an assessment from being published with an empty or invalid rubric scope where the assessment requires rubric-based reporting;
- do not silently add new criteria when the source catalogue is updated later.

**Recommended snapshot shape (conceptual, not yet implemented):**
```json
{
  "schemaVersion": 2,
  "scope": {
    "selectionMode": "SELECTED_CRITERIA",
    "criterionCodes": ["<stable-source-criterion-id>"],
    "strandCodes": ["<source-strand-id>"],
    "subStrandCodes": ["<source-sub-strand-id>"]
  },
  "source": {
    "provenance": "KICD_CURRICULUM",
    "documentRevision": "2024-revised",
    "isbn": "<verified-isbn>",
    "url": "<official-kicd-url>",
    "pageReferences": ["<verified-page>"]
  }
}
```

The example is a shape proposal only. Do not persist placeholder identifiers or invent KICD criterion codes. If the source does not supply stable codes, assign deterministic internal IDs and retain the original heading/indicator text only where reproduction is authorised.

## Remaining evidence and release gates

- [ ] Capture exact Grade 1–3 reader title page, revision, ISBN, page count and checksum.
- [ ] Capture Grade 4 CRE reader URL, title page, revision, ISBN, page count and checksum.
- [ ] Capture Grade 5 and Grade 6 revised design ISBNs, rubric page ranges and checksums.
- [ ] Capture Grade 7, Grade 8 and Grade 9 rubric page ranges and checksums.
- [ ] Verify all nine grades' rubric structures and whether indicators are arranged consistently.
- [ ] Obtain written permission / licence confirmation before storing KICD descriptor text or distributing it to users.
- [ ] Implement selected-criterion scope in catalogue and immutable assessment snapshot only after source inventory and rights review are complete.
- [ ] Add regression tests for mixed-strand selections, omitted criteria, stale catalogue revisions, snapshot immutability and no implicit numeric conversion.

## Official source links

- [KICD Lower Primary curriculum library](https://kicd.ac.ke/cbc-materials/lower-primary/)
- [KICD Upper Primary curriculum library](https://kicd.ac.ke/cbc-materials/curriculum-designs/upper-primary-designs/)
- [KICD Junior School curriculum library](https://kicd.ac.ke/cbc-materials/curriculum-designs/junior-school-designs/)
- [KICD Regular Curriculum Designs](https://kicd.ac.ke/cbc-materials/curriculum-designs/)

## Verification notes

- KICD's official library currently lists CRE under Grades 1–3, Grade 4, Grade 5, Grade 6, Grade 7, Grade 8 and Grade 9.
- The Grade 7 and Grade 8 PDFs' front matter explicitly reserves rights and requires prior written permission for reproduction. Do not infer a public-domain or open licence from public web availability.
- No KICD rubric content has been added to the database by this inventory work.

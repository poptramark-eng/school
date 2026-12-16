import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getSubmissionBlocker } from "@/lib/assessments/submission";
import { normalizeLearnerIdentifier } from "@/lib/schools/validation";
import { getSchoolLearnerPageCount, parseSchoolLearnerPage, SCHOOL_LEARNER_PAGE_SIZE } from "@/lib/schools/learner-pagination";

function nairobiToday(): Date {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
}

export type SchoolAssessmentLearnerPage =
  | { kind: "unauthenticated" | "profile_missing" | "forbidden" | "school_unavailable" | "assessment_unavailable" | "candidate_selection_locked" | "unavailable" }
  | {
      kind: "ready";
      learners: Array<{ id: string; learnerIdentifier: string; displayName: string }>;
      total: number;
      page: number;
      pageCount: number;
      pageSize: number;
    };

export async function searchSchoolAssessmentLearners(
  schoolId: string,
  assessmentId: string,
  searchValue: unknown,
  pageValue: unknown
): Promise<SchoolAssessmentLearnerPage> {
  let authUserId: string;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    authUserId = result.data.user.id;
  } catch {
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "SCHOOL", schoolId });
    if (!context || !hasPermission(context, "school.assessments.candidates.manage")) return { kind: "forbidden" };

    const now = new Date();
    const today = nairobiToday();
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, status: true }
    });
    if (!school || school.status !== "ACTIVE") return { kind: "school_unavailable" };

    const participation = await prisma.assessmentSchool.findFirst({
      where: {
        assessmentId,
        status: { in: ["ACCEPTED", "ACTIVE"] },
        councilSchool: {
          schoolId,
          status: "ACTIVE",
          school: { status: "ACTIVE" },
          AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
        },
        assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
      },
      select: { id: true, submission: { select: { id: true } } }
    });
    if (!participation) return { kind: "assessment_unavailable" };
    if (participation.submission) return { kind: "candidate_selection_locked" };

    const selectedRows = await prisma.assessmentCandidate.findMany({
      where: { assessmentSchoolId: participation.id },
      select: { learnerId: true }
    });
    const selectedLearnerIds = selectedRows.map((item) => item.learnerId);
    const searchTerm = typeof searchValue === "string"
      ? searchValue.trim().replace(/\s+/g, " ").slice(0, 100)
      : "";
    const normalizedSearch = normalizeLearnerIdentifier(searchTerm).slice(0, 64);
    const learnerSearch = searchTerm
      ? [
          ...(normalizedSearch ? [{ normalizedIdentifier: { startsWith: normalizedSearch } }] : []),
          { displayName: { contains: searchTerm, mode: "insensitive" as const } }
        ]
      : [];
    const learnerWhere = {
      schoolId,
      status: "ACTIVE" as const,
      startsOn: { lte: today },
      OR: [{ endsOn: null }, { endsOn: { gt: today } }],
      ...(selectedLearnerIds.length ? { learnerId: { notIn: selectedLearnerIds } } : {}),
      ...(searchTerm ? { learner: { is: { OR: learnerSearch } } } : {})
    };
    const total = await prisma.schoolEnrolment.count({ where: learnerWhere });
    const pageCount = getSchoolLearnerPageCount(total);
    const page = Math.min(parseSchoolLearnerPage(pageValue), pageCount);
    const enrolments = await prisma.schoolEnrolment.findMany({
      where: learnerWhere,
      orderBy: [{ learner: { displayName: "asc" } }, { learnerId: "asc" }],
      skip: (page - 1) * SCHOOL_LEARNER_PAGE_SIZE,
      take: SCHOOL_LEARNER_PAGE_SIZE,
      select: { learner: { select: { id: true, learnerIdentifier: true, displayName: true } } }
    });

    return {
      kind: "ready",
      learners: enrolments.map((item) => item.learner),
      total,
      page,
      pageCount,
      pageSize: SCHOOL_LEARNER_PAGE_SIZE
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("School assessment learner search failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export type SchoolAssessmentWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      actorName: string;
      school: { id: string; name: string };
      assessment: { id: string; title: string; periodLabel: string; status: string; closesAt: Date | null };
      participation: { id: string; status: string };
      grades: Array<{ id: string; gradeCode: string; gradeLabel: string; areas: Array<{ id: string; code: string; name: string; maxMark: string; required: boolean }> }>;
      learners: Array<{ id: string; learnerIdentifier: string; displayName: string }>;
      learnerTotal: number;
      learnerPage: number;
      learnerPageCount: number;
      learnerPageSize: number;
      streams: Array<{ id: string; code: string; name: string }>;
      candidates: Array<{ id: string; learnerId: string; learnerName: string; gradeId: string; gradeLabel: string; streamId: string | null; streamName: string | null; assignedAreaIds: string[]; completenessState: string | null; results: Array<{ id: string; areaId: string; markState: string; numericMark: string | null }> }>;
      submission: { id: string; status: string; revisionId: string | null; revisionNumber: number | null; revisionStatus: string | null; revisionReason: string | null } | null;
      canSelectCandidates: boolean;
      canEnterResults: boolean;
      canSubmitResults: boolean;
      canImportResults: boolean;
      imports: Array<{ id: string; status: string; createdAt: Date; originalName: string }>;
    };

export async function getSchoolAssessmentWorkspace(schoolId: string, assessmentId: string, options: { learnerPage?: unknown } = {}): Promise<SchoolAssessmentWorkspace> {
  let authUserId: string;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    authUserId = result.data.user.id;
  } catch {
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "SCHOOL", schoolId });
    if (!context || !hasPermission(context, "school.workspace.read")) return { kind: "forbidden" };

    const now = new Date();
    const today = nairobiToday();
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, status: true } });
    if (!school) return { kind: "not_found" };
    if (school.status !== "ACTIVE") return { kind: "forbidden" };

    const participation = await prisma.assessmentSchool.findFirst({
      where: {
        assessmentId,
        status: { in: ["ACCEPTED", "ACTIVE"] },
        councilSchool: {
          schoolId, status: "ACTIVE", school: { status: "ACTIVE" },
          AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
        },
        assessment: { council: { status: "ACTIVE" } }
      },
      select: {
        id: true, status: true,
        assessment: { select: { id: true, title: true, periodLabel: true, status: true, closesAt: true } },
        grades: {
          where: { grade: { status: "ACTIVE" } },
          select: { grade: { select: { id: true, gradeCode: true, gradeLabel: true, areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, code: true, name: true, maxMark: true, required: true } } } } }
        },
        submission: {
          select: {
            id: true, status: true, currentRevisionId: true,
            currentRevision: {
              select: {
                id: true, revisionNumber: true, status: true, revisionReason: true,
                candidateResults: {
                  select: {
                    id: true, assessmentCandidateId: true, assessmentGradeId: true, completenessState: true,
                    learningAreaResults: { select: { id: true, assessmentLearningAreaId: true, markState: true, numericMark: true, learningArea: { select: { required: true, status: true } } } }
                  }
                }
              }
            }
          }
        }
      }
    });
    if (!participation) return { kind: "not_found" };
    const assessmentOpen = participation.assessment.status === "OPEN" && !!participation.assessment.closesAt && participation.assessment.closesAt > now;
    const canSelectCandidates = assessmentOpen && !participation.submission && hasPermission(context, "school.assessments.candidates.manage");

    const [streams, candidateRows] = await Promise.all([
      canSelectCandidates
        ? prisma.schoolStream.findMany({ where: { schoolId, status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } })
        : Promise.resolve([]),
      prisma.assessmentCandidate.findMany({
        where: { assessmentSchoolId: participation.id },
        orderBy: [{ grade: { gradeCode: "asc" } }, { learnerNameSnapshot: "asc" }],
        select: {
          id: true, learnerId: true, learnerNameSnapshot: true, assessmentGradeId: true, schoolStreamId: true,
          stream: { select: { name: true } },
          grade: { select: { gradeLabel: true } }
        }
      })
    ]);
    const selectedLearnerIds = new Set(candidateRows.map((item) => item.learnerId));
    const learnerWhere = {
      schoolId, status: "ACTIVE" as const, startsOn: { lte: today },
      OR: [{ endsOn: null }, { endsOn: { gt: today } }],
      ...(selectedLearnerIds.size ? { learnerId: { notIn: [...selectedLearnerIds] } } : {})
    };
    const learnerTotal = canSelectCandidates ? await prisma.schoolEnrolment.count({ where: learnerWhere }) : 0;
    const learnerPageCount = getSchoolLearnerPageCount(learnerTotal);
    const learnerPage = Math.min(parseSchoolLearnerPage(options.learnerPage), learnerPageCount);
    const enrolments = canSelectCandidates ? await prisma.schoolEnrolment.findMany({
      where: learnerWhere,
      orderBy: [{ learner: { displayName: "asc" } }, { learnerId: "asc" }],
      skip: (learnerPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
      take: SCHOOL_LEARNER_PAGE_SIZE,
      select: { learner: { select: { id: true, learnerIdentifier: true, displayName: true } } }
    }) : [];

    const currentRevision = participation.submission?.currentRevision ?? null;
    const candidateCount = await prisma.assessmentCandidate.count({ where: { assessmentSchoolId: participation.id } });
    const importRows = await prisma.importBatch.findMany({
      where: { assessmentId, assessmentSchoolId: participation.id },
      orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, status: true, createdAt: true, sourceFile: { select: { originalName: true, uploadedBy: true } } }
    });
    const resultsByCandidate = new Map((currentRevision?.candidateResults ?? []).map((item) => [item.assessmentCandidateId, item]));
    const schoolAdmin = hasPermission(context, "school.staff.manage");
    const teacherAssignments = schoolAdmin ? [] : await prisma.teacherAssignment.findMany({
      where: { membershipId: context.membership.id, status: "ACTIVE", learningArea: { is: { grade: { is: { assessmentId } } } } },
      select: { assessmentLearningAreaId: true, schoolStreamId: true, learningArea: { select: { assessmentGradeId: true } } }
    });
    const candidates = candidateRows.flatMap((item) => {
      const grade = participation.grades.find((entry) => entry.grade.id === item.assessmentGradeId)?.grade;
      const assignedAreaIds = schoolAdmin
        ? (grade?.areas.map((area) => area.id) ?? [])
        : [...new Set(teacherAssignments.filter((assignment) =>
            assignment.learningArea.assessmentGradeId === item.assessmentGradeId &&
            (assignment.schoolStreamId === null || assignment.schoolStreamId === item.schoolStreamId)
          ).map((assignment) => assignment.assessmentLearningAreaId))];
      if (!assignedAreaIds.length) return [];
      const result = resultsByCandidate.get(item.id);
      return [{
        id: item.id, learnerId: item.learnerId, learnerName: item.learnerNameSnapshot,
        gradeId: item.assessmentGradeId, gradeLabel: item.grade.gradeLabel, streamId: item.schoolStreamId, streamName: item.stream?.name ?? null,
        assignedAreaIds,
        completenessState: result?.completenessState ?? null,
        results: (result?.learningAreaResults ?? []).filter((area) => assignedAreaIds.includes(area.assessmentLearningAreaId)).map((area) => ({
          id: area.id, areaId: area.assessmentLearningAreaId, markState: area.markState,
          numericMark: area.numericMark?.toString() ?? null
        }))
      }];
    });
    const canEnterResults = assessmentOpen && candidates.length > 0 &&
      hasPermission(context, "school.assessments.results.enter") &&
      (!participation.submission || (participation.submission.status === "DRAFT" && currentRevision?.status === "DRAFT"));
    const submissionBlocker = currentRevision ? getSubmissionBlocker(candidateCount, currentRevision.candidateResults.map((candidate) => ({
      completenessState: candidate.completenessState,
      requiredMarkStates: candidate.learningAreaResults.filter((item) => item.learningArea.required && item.learningArea.status === "ACTIVE").map((item) => item.markState),
      expectedRequiredMarkCount: participation.grades.find((grade) => grade.grade.id === candidate.assessmentGradeId)?.grade.areas.filter((area) => area.required).length ?? 0
    }))) : "NO_CANDIDATES";
    const canSubmitResults = assessmentOpen && !!participation.submission && participation.submission.status === "DRAFT" && currentRevision?.status === "DRAFT" &&
      hasPermission(context, "school.assessments.submit") && submissionBlocker === null;
    const hasPendingImport = importRows.some((item) => !["COMMITTED", "FAILED", "REJECTED"].includes(item.status));
    const canManageImport = schoolAdmin || (hasPermission(context, "school.assessments.results.enter") && teacherAssignments.length > 0);
    const canImportResults = assessmentOpen && candidates.length > 0 && !hasPendingImport && canManageImport &&
      (!participation.submission || (participation.submission.status === "DRAFT" && currentRevision?.status === "DRAFT" &&
        (!schoolAdmin || (currentRevision?.candidateResults.length ?? 0) === 0)));

    return {
      kind: "ready",
      actorName: profile.displayName,
      school: { id: school.id, name: school.name },
      assessment: { id: participation.assessment.id, title: participation.assessment.title, periodLabel: participation.assessment.periodLabel, status: participation.assessment.status, closesAt: participation.assessment.closesAt },
      participation: { id: participation.id, status: participation.status },
      grades: participation.grades.map((item) => ({
        id: item.grade.id, gradeCode: item.grade.gradeCode, gradeLabel: item.grade.gradeLabel,
        areas: item.grade.areas.map((area) => ({ ...area, maxMark: area.maxMark.toString() }))
      })),
      learners: enrolments.map((item) => item.learner),
      learnerTotal,
      learnerPage,
      learnerPageCount,
      learnerPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      streams,
      candidates,
      submission: participation.submission ? {
        id: participation.submission.id, status: participation.submission.status,
        revisionId: currentRevision?.id ?? null, revisionNumber: currentRevision?.revisionNumber ?? null,
        revisionStatus: currentRevision?.status ?? null, revisionReason: currentRevision?.revisionReason ?? null
      } : null,
      canSelectCandidates,
      canEnterResults,
      canSubmitResults,
      canImportResults,
      imports: canManageImport ? importRows.filter((item) => schoolAdmin || item.sourceFile.uploadedBy === profile.id).map((item) => ({ id: item.id, status: item.status, createdAt: item.createdAt, originalName: item.sourceFile.originalName })) : []
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("School assessment workspace query failed", { name: typeof value.name === "string" ? value.name : "UnknownError", code: typeof value.code === "string" ? value.code : undefined });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

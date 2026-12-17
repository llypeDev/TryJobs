import {
  type CandidateFactDocument,
  type TextProvenance,
  unionWorkIntervals,
} from "./ats-parser";
import type { StructuredCriterion } from "./criteria-builder";
import { evaluationText, roleYearsText } from "./evaluation-text";
import { createTermReader, type TermReader } from "./language";
import { buildCandidateSkillProfiles } from "./skill-profiler";
import {
  applySemanticThresholds,
  resolveSemanticThresholds,
  type SemanticAssistResult,
  type SemanticAssistThresholds,
} from "./matching/semantic-assist";
import {
  isRelatedOccupationNotEquivalent,
  isSameOccupationFamily,
  normalizeJobTitle,
} from "./taxonomy/occupation-concepts";
import {
  isRelatedButNotEquivalent,
  relatedSkillLabels,
} from "./taxonomy/skill-concepts";
import type {
  CriterionEvidenceFragment,
  CriterionStatus,
  MatchMethod,
  StructuredCriterionResult,
} from "./types";

function roleEvidence(role: { company: string; title: string }, snippet: string): string {
  return evaluationText("roleEvidence", { company: role.company, title: role.title, evidence: snippet });
}

function supportingEvidenceForRoles(
  matches: Array<{ role: { company: string; title: string }; snippet: string; provenance: TextProvenance; method: MatchMethod }>,
): CriterionEvidenceFragment[] {
  return matches.map((match, index) => ({
    id: `role-evidence:${index + 1}`,
    verbatimSnippet: roleEvidence(match.role, match.snippet),
    strength: "demonstrated",
    method: match.method,
    confidence: 95,
    provenance: match.provenance,
  }));
}

/** Version of the deterministic criterion matcher (Audit doc §5.1). Bump on matching-behavior changes. */
export const CRITERION_MATCHER_VERSION = "matcher-v4";

/**
 * Whether a skills list names the term. In Portuguese, lists also say what the
 * candidate does not have ("Não possuo CNH"), which is not a claim.
 */
function declares(terms: TermReader, text: string, term: string): boolean {
  return terms.mentions(text, term) && !(terms.portuguese && terms.negates(text, term));
}

/**
 * Finds a real source fragment evidencing a semantic-assist concept.
 * A provider claim with no verifiable fragment is not evidence (§2.1) —
 * callers must fall through to `not_demonstrated` when this returns null.
 */
function findFragmentForConcept(
  concept: string,
  facts: CandidateFactDocument,
  terms: TermReader,
  additionalContext?: {
    answers?: Array<{ question: string; answer: string }>;
    profileSkills?: string[];
  },
): { snippet: string; provenance: TextProvenance } | null {
  for (const role of facts.workHistory) {
    if (terms.mentions(role.title, concept)) {
      return { snippet: evaluationText("heldRole", { title: role.title }), provenance: role.provenance };
    }
    for (const ach of role.achievements) {
      if (terms.mentions(ach.text, concept) && !terms.negates(ach.text, concept)) {
        return { snippet: ach.text, provenance: ach.provenance };
      }
    }
  }
  for (const skill of facts.declaredSkills) {
    if (declares(terms, skill.name, concept)) {
      return { snippet: evaluationText("declaredSkill", { skill: skill.name }), provenance: skill.provenance };
    }
  }
  const profileHit = additionalContext?.profileSkills?.find((term) => terms.mentions(term, concept));
  if (profileHit) {
    return {
      snippet: evaluationText("profileSkill", { skill: profileHit }),
      provenance: { sourceType: "candidate_profile", rawText: profileHit },
    };
  }
  if (additionalContext?.answers) {
    for (const qa of additionalContext.answers) {
      if (terms.mentions(qa.answer, concept)) {
        return {
          snippet: evaluationText("applicationAnswer", { question: qa.question, answer: qa.answer }),
          provenance: { sourceType: "application_qa", rawText: qa.answer },
        };
      }
    }
  }
  return null;
}

/**
 * Builds a criterion result from an engine-thresholded semantic resolution.
 * Knockout gates demand certainty: only a semantic `met` passes; a semantic
 * `partially_met` on a knockout fails the gate (uncertain identity must not
 * satisfy a hard constraint) and always escalates to human review downstream.
 */
function buildSemanticAssistResult(
  criterion: StructuredCriterion,
  resolution: SemanticAssistResult,
  fragment: { snippet: string; provenance: TextProvenance },
  applied: { status: "met" | "partially_met"; rawScore: number },
): StructuredCriterionResult {
  // A1: never invent similarity=1. Authority already required a real similarity
  // via applySemanticThresholds; surface the numeric value only when finite.
  const similarity =
    typeof resolution.similarity === "number" && Number.isFinite(resolution.similarity)
      ? resolution.similarity
      : undefined;
  return {
    criterionId: criterion.id,
    label: criterion.label,
    type: criterion.type,
    status: applied.status,
    rawScore: applied.rawScore,
    weight: criterion.weight,
    importance: criterion.importance,
    isKnockout: criterion.isKnockout,
    knockoutFailed: criterion.isKnockout && applied.status !== "met",
    evidence: {
      verbatimSnippet: evaluationText("semanticMatch", {
        evidence: fragment.snippet,
        target: criterion.canonicalName ?? criterion.label,
        model: resolution.modelId,
      }),
      strength: "inferred_assist",
      method: "semantic_assist",
      confidence: Math.max(1, Math.min(99, Math.round((similarity ?? 0.7) * 100))),
      provenance: fragment.provenance,
      canonicalSkillName: criterion.canonicalName,
      aiResolutionDetails: {
        modelId: resolution.modelId,
        rationale: resolution.rationale ?? "",
        rawEquivalenceConfidence: similarity ?? 0,
        targetConcept: resolution.targetConcept,
        modelVersion: resolution.modelVersion,
        similarity,
        decision: resolution.decision,
      },
    },
    missingReason:
      applied.status === "met"
        ? null
        : evaluationText("semanticOnlyRelated"),
  };
}

/**
 * Phase 6 assist attempt shared by skill and title criteria. Returns a result
 * when the resolution survives thresholds AND cites a real fragment;
 * otherwise null (caller falls through to `not_demonstrated`).
 */
function trySemanticAssist(
  criterion: StructuredCriterion,
  facts: CandidateFactDocument,
  terms: TermReader,
  additionalContext: {
    answers?: Array<{ question: string; answer: string }>;
    profileSkills?: string[];
    semanticResolutions?: Map<string, SemanticAssistResult>;
    semanticThresholds?: SemanticAssistThresholds;
  } | undefined,
): StructuredCriterionResult | null {
  const resolution = additionalContext?.semanticResolutions?.get(criterion.id);
  if (!resolution) return null;
  const applied = applySemanticThresholds(
    resolution,
    resolveSemanticThresholds(additionalContext?.semanticThresholds),
  );
  if (!applied) return null;
  const fragment = findFragmentForConcept(resolution.targetConcept, facts, terms, additionalContext);
  if (!fragment) return null;
  return buildSemanticAssistResult(criterion, resolution, fragment, applied);
}

/**
 * Matches structured criteria against candidate facts deterministically.
 * Returns criterion results with explicit status, evidence strength, full snippet, and provenance.
 */
export function matchCriteriaAgainstFacts(
  criteria: StructuredCriterion[],
  facts: CandidateFactDocument,
  additionalContext?: {
    answers?: Array<{ question: string; answer: string }>;
    profileSkills?: string[];
    /**
     * Phase 6 (§14): precomputed semantic resolutions keyed by criterion id.
     * Data, not I/O — safe to apply synchronously. Absent map = purely
     * deterministic evaluation.
     */
    semanticResolutions?: Map<string, SemanticAssistResult>;
    semanticThresholds?: SemanticAssistThresholds;
  },
): StructuredCriterionResult[] {
  // Skill profiles are derived once per evaluation and reused for every
  // criterion. This keeps skill-specific duration aligned with the canonical
  // evidence/timeline layer while preserving the legacy role-union fallback
  // for unresolved custom criteria.
  const skillProfiles = buildCandidateSkillProfiles(facts, additionalContext);
  const terms = createTermReader(facts.rawText);

  return criteria.map((criterion) => {
    // 0. EXCLUDED CONSTRAINT (§3.4 Taleo-style, recruiter-governed).
    // Inverted semantics: evidence of the excluded skill = violation (disqualify);
    // absence of evidence = constraint satisfied. Never auto-created (§2.3).
    if (criterion.excluded) {
      const searchTokens = [
        criterion.label,
        criterion.canonicalName ?? criterion.label,
        ...criterion.targetTokens,
        ...criterion.recruiterAliases,
      ]
        .filter(Boolean)
        .sort((a, b) => b.length - a.length);

      let violation: { snippet: string; provenance: TextProvenance } | null = null;
      for (const role of facts.workHistory) {
        for (const ach of role.achievements) {
          for (const token of searchTokens) {
            if (terms.mentions(ach.text, token) && !terms.negates(ach.text, token)) {
              violation = { snippet: ach.text, provenance: ach.provenance };
              break;
            }
          }
          if (violation) break;
        }
        if (violation) break;
      }
      if (!violation) {
        for (const skill of facts.declaredSkills) {
          for (const token of searchTokens) {
            if (declares(terms, skill.name, token)) {
              violation = { snippet: skill.name, provenance: skill.provenance };
              break;
            }
          }
          if (violation) break;
        }
      }

      if (violation) {
        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status: "not_met",
          rawScore: 0,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          excluded: true,
          knockoutFailed: true, // violated an excluded constraint -> disqualify
          evidence: {
            verbatimSnippet: violation.snippet,
            strength: "demonstrated",
            method: "deterministic_exact",
            confidence: 90,
            provenance: violation.provenance,
            canonicalSkillName: criterion.canonicalName,
          },
          missingReason: evaluationText("excludedSkillFound", { skill: criterion.label }),
        };
      }
      return {
        criterionId: criterion.id,
        label: criterion.label,
        type: criterion.type,
        status: "met",
        rawScore: 100,
        weight: criterion.weight,
        importance: criterion.importance,
        isKnockout: criterion.isKnockout,
        excluded: true,
        knockoutFailed: false, // excluded skill absent -> constraint satisfied
        evidence: null,
        missingReason: null,
      };
    }

    // 1. EXPERIENCE DURATION CRITERION
    if (criterion.type === "experience_duration" || criterion.type === "experience_years") {
      const requiredMonths = criterion.minimumMonths ?? 0;
      const actualMonths = facts.totalWorkDurationMonths;
      const actualYears = facts.totalExperienceYears;
      const requiredYears = Math.round((requiredMonths / 12) * 10) / 10;

      if (actualMonths === 0 && facts.workHistory.length === 0) {
        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status: "unknown",
          rawScore: null,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          knockoutFailed: false,
          evidence: null,
          missingReason: evaluationText("noTimeline"),
        };
      }

      const roleSummary = facts.workHistory
        .map((r) => roleYearsText(r.company, r.durationMonths))
        .slice(0, 4)
        .join(", ");

      if (actualMonths >= requiredMonths) {
        const snippet = evaluationText("experienceMet", {
          years: actualYears,
          count: facts.workHistory.length,
          required: requiredYears,
          roles: roleSummary,
        });
        const firstRoleProvenance = facts.workHistory[0]?.provenance ?? {
          sourceType: "resume",
          section: "experience",
          rawText: snippet,
        };

        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status: "met",
          rawScore: 100,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          knockoutFailed: false,
          evidence: {
            verbatimSnippet: snippet,
            strength: "demonstrated",
            method: "structural_date_calc",
            confidence: facts.workTimelineConfidence === "high" ? 95 : 80,
            provenance: firstRoleProvenance,
          },
          missingReason: null,
        };
      }

      // Less experience than required
      const ratio = requiredMonths > 0 ? actualMonths / requiredMonths : 0;
      const rawScore = Math.max(10, Math.round(ratio * 100));
      const snippet = evaluationText("experienceShort", {
        years: actualYears,
        count: facts.workHistory.length,
        required: requiredYears,
        roles: roleSummary,
      });

      return {
        criterionId: criterion.id,
        label: criterion.label,
        type: criterion.type,
        status: ratio >= 0.75 ? "partially_met" : "not_met",
        rawScore,
        weight: criterion.weight,
        importance: criterion.importance,
        isKnockout: criterion.isKnockout,
        knockoutFailed: criterion.isKnockout,
        evidence: {
          verbatimSnippet: snippet,
          strength: "demonstrated",
          method: "structural_date_calc",
          confidence: 85,
          provenance: facts.workHistory[0]?.provenance ?? {
            sourceType: "resume",
            section: "experience",
            rawText: snippet,
          },
        },
        missingReason: evaluationText("experienceMissing", { required: requiredYears, years: actualYears }),
      };
    }

    // 2. EDUCATION CRITERION
    if (criterion.type === "education") {
      const highest = facts.highestEducation;
      // C2: use rubric/job rank when provided; never invent bachelor (rank 3).
      const minRank = criterion.minimumEducationLevelRank;

      if (!highest) {
        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status: "unknown",
          rawScore: null,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          knockoutFailed: false,
          evidence: null,
          missingReason: evaluationText("noEducation"),
        };
      }

      const eduSnippet = highest.institution
        ? `${highest.degreeName} — ${highest.institution}`
        : highest.degreeName;

      // C1: unrecognized education lines stay unknown — not a false bachelor met.
      if (highest.normalizedLevel === "unknown" || highest.levelRank <= 0) {
        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status: "unknown",
          rawScore: null,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          knockoutFailed: false,
          evidence: {
            verbatimSnippet: evaluationText("educationUnrecognized", { education: eduSnippet }),
            strength: "declared",
            method: "deterministic_exact",
            confidence: 40,
            provenance: highest.provenance,
          },
          missingReason: evaluationText("educationLevelUnknown"),
        };
      }

      // No configured minimum → any recognized credential satisfies the criterion.
      if (minRank == null) {
        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status: "met",
          rawScore: 100,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          knockoutFailed: false,
          evidence: {
            verbatimSnippet: evaluationText("educationDetected", { education: eduSnippet }),
            strength: "credentialed",
            method: "deterministic_exact",
            confidence: 90,
            provenance: highest.provenance,
          },
          missingReason: null,
        };
      }

      if (highest.levelRank >= minRank) {
        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status: "met",
          rawScore: 100,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          knockoutFailed: false,
          evidence: {
            verbatimSnippet: evaluationText("educationMet", { education: eduSnippet }),
            strength: "credentialed",
            method: "deterministic_exact",
            confidence: 95,
            provenance: highest.provenance,
          },
          missingReason: null,
        };
      }

      return {
        criterionId: criterion.id,
        label: criterion.label,
        type: criterion.type,
        status: "not_met",
        rawScore: 50,
        weight: criterion.weight,
        importance: criterion.importance,
        isKnockout: criterion.isKnockout,
        knockoutFailed: criterion.isKnockout,
        evidence: {
          verbatimSnippet: evaluationText("educationBelow", { education: eduSnippet }),
          strength: "credentialed",
          method: "deterministic_exact",
          confidence: 90,
          provenance: highest.provenance,
        },
        missingReason: evaluationText("educationTooLow"),
      };
    }

    // 2.5 DOMAIN TITLE / OCCUPATION CRITERION (Phase 3).
    if (criterion.type === "domain_title") {
      const target = normalizeJobTitle(criterion.canonicalName ?? criterion.label);

      if (!target.occupationId) {
        return {
          criterionId: criterion.id, label: criterion.label, type: criterion.type,
          status: "unknown", rawScore: null, weight: criterion.weight,
          importance: criterion.importance, isKnockout: criterion.isKnockout,
          knockoutFailed: false, evidence: null,
          missingReason: evaluationText("targetTitleUnknown", { title: criterion.label }),
        };
      }

      let bestRole: {
        company: string; title: string;
        kind: "exact" | "family" | "related";
        confidence: number; provenance: TextProvenance;
      } | null = null;

      for (const role of facts.workHistory) {
        const cand = normalizeJobTitle(role.title);
        if (!cand.occupationId) continue;
        if (cand.occupationId === target.occupationId) {
          bestRole = { company: role.company, title: role.title, kind: "exact", confidence: 95, provenance: role.provenance };
          break;
        }
        if (isRelatedOccupationNotEquivalent(target.occupationId, cand.occupationId)) {
          if (!bestRole || bestRole.kind === "family") {
            bestRole = { company: role.company, title: role.title, kind: "related", confidence: 55, provenance: role.provenance };
          }
          continue;
        }
        if (isSameOccupationFamily(target.occupationId, cand.occupationId)) {
          if (!bestRole) {
            bestRole = { company: role.company, title: role.title, kind: "family", confidence: 70, provenance: role.provenance };
          }
        }
      }

      if (!bestRole) {
        // Phase 6: semantic assist is the last resort before absence. Runs
        // only when no deterministic occupation evidence exists (§14.1).
        const assisted = trySemanticAssist(criterion, facts, terms, additionalContext);
        if (assisted) return assisted;
        return {
          criterionId: criterion.id, label: criterion.label, type: criterion.type,
          status: "not_demonstrated", rawScore: null, weight: criterion.weight,
          importance: criterion.importance, isKnockout: criterion.isKnockout,
          knockoutFailed: criterion.isKnockout, evidence: null,
          missingReason: evaluationText("noTitleMatch", { target: criterion.label }),
        };
      }

      const statusMap = { exact: "met", family: "partially_met", related: "partially_met" } as const;
      const scoreMap = { exact: 100, family: 60, related: 45 } as const;
      const status = statusMap[bestRole.kind];
      const rawScore = scoreMap[bestRole.kind];
      const textMap = { exact: "titleMatch", family: "titleFamily", related: "titleRelated" } as const;
      // The job's own title: the taxonomy name is English and the recruiter never wrote it.
      const snippet = evaluationText(textMap[bestRole.kind], {
        company: bestRole.company,
        title: bestRole.title,
        target: criterion.label,
      });

      return {
        criterionId: criterion.id, label: criterion.label, type: criterion.type,
        status, rawScore, weight: criterion.weight,
        importance: criterion.importance, isKnockout: criterion.isKnockout,
        knockoutFailed: criterion.isKnockout && status !== "met",
        evidence: {
          verbatimSnippet: snippet,
          strength: bestRole.kind === "exact" ? "demonstrated" : "inferred_assist",
          method: bestRole.kind === "exact" ? "deterministic_exact" : "deterministic_stem",
          confidence: bestRole.confidence,
          provenance: bestRole.provenance,
        },
        missingReason: status === "met" ? null : evaluationText("titlePartial", { target: criterion.label }),
      };
    }

    // 3. SKILL / EXTENSIBLE CRITERIA MATCHING
    const searchTokens = [
      criterion.label,
      criterion.canonicalName ?? criterion.label,
      ...criterion.targetTokens,
      ...criterion.recruiterAliases,
    ]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    // Priority A: Search work experience achievements and titles
    const matchingRoles: Array<{
      role: (typeof facts.workHistory)[number];
      snippet: string;
      provenance: TextProvenance;
      method: MatchMethod;
    }> = [];

    for (const role of facts.workHistory) {
      let matchedInRole = false;
      for (const ach of role.achievements) {
        for (const token of searchTokens) {
          if (terms.mentions(ach.text, token) && !terms.negates(ach.text, token)) {
            const method: MatchMethod =
              token.toLowerCase() === criterion.label.toLowerCase()
                ? "deterministic_exact"
                : criterion.recruiterAliases.some((a) => a.toLowerCase() === token.toLowerCase())
                ? "recruiter_alias"
                : "built_in_alias";
            matchingRoles.push({
              role,
              snippet: ach.text,
              provenance: ach.provenance,
              method,
            });
            matchedInRole = true;
            break;
          }
        }
        if (matchedInRole) break;
      }

      if (!matchedInRole) {
        for (const token of searchTokens) {
          if (terms.mentions(role.title, token)) {
            matchingRoles.push({
              role,
              snippet: evaluationText("heldRole", { title: role.title }),
              provenance: role.provenance,
              method:
                token.toLowerCase() === criterion.label.toLowerCase()
                  ? "deterministic_exact"
                  : "built_in_alias",
            });
            break;
          }
        }
      }
    }

    // A1. Skill with specific duration requirement (e.g. "3+ years Python")
    if (criterion.minimumMonths && criterion.minimumMonths > 0) {
      const requiredMonths = criterion.minimumMonths;
      const requiredYears = Math.round((requiredMonths / 12) * 10) / 10;

      if (matchingRoles.length > 0) {
        const profileDuration = criterion.conceptId
          ? skillProfiles.profiles.find((profile) => profile.conceptId === criterion.conceptId)?.relevantDuration
          : undefined;
        const provenDurationMonths =
          profileDuration?.exactMonths ?? profileDuration?.lowerBoundMonths ?? 0;
        const possibleDurationMonths =
          profileDuration?.upperBoundMonths ?? unionWorkIntervals(matchingRoles.map((m) => m.role));
        const hasExactDuration = profileDuration?.exactMonths !== null && profileDuration?.exactMonths !== undefined;
        const actualYears = Math.round((provenDurationMonths / 12) * 10) / 10;
        const possibleYears = Math.round((possibleDurationMonths / 12) * 10) / 10;
        const roleSummary = matchingRoles.map((m) => m.role.company).slice(0, 3).join(", ");
        const first = matchingRoles[0]!;

        if (provenDurationMonths >= requiredMonths) {
          const snippet = evaluationText(hasExactDuration ? "skillYearsMet" : "skillYearsAtLeast", {
            years: actualYears,
            skill: criterion.label,
            count: matchingRoles.length,
            companies: roleSummary,
            required: requiredYears,
          });
          return {
            criterionId: criterion.id,
            label: criterion.label,
            type: criterion.type,
            status: "met",
            rawScore: 100,
            weight: criterion.weight,
            importance: criterion.importance,
            isKnockout: criterion.isKnockout,
            knockoutFailed: false,
            evidence: {
              verbatimSnippet: snippet,
              strength: "demonstrated",
              method: first.method,
              confidence: 95,
              provenance: first.provenance,
              canonicalSkillName: criterion.canonicalName,
              relevantDurationMonths: provenDurationMonths,
              relevantDurationUpperBoundMonths: possibleDurationMonths,
              lastEvidenceDate: profileDuration?.lastEvidenceDate,
              supportingEvidence: supportingEvidenceForRoles(matchingRoles),
            },
            missingReason: null,
          };
        }

        // Less duration than required for this specific skill
        const ratio = requiredMonths > 0 ? Math.min(1, possibleDurationMonths / requiredMonths) : 0;
        const status: CriterionStatus = criterion.isKnockout && possibleDurationMonths < requiredMonths
          ? "not_met"
          : "partially_met";
        const rawScore = Math.max(25, Math.round(ratio * 90));
        const snippet = hasExactDuration
          ? evaluationText("skillYearsShort", {
              years: actualYears,
              skill: criterion.label,
              count: matchingRoles.length,
              companies: roleSummary,
              required: requiredYears,
            })
          : evaluationText("skillYearsPossible", {
              years: possibleYears,
              skill: criterion.label,
              companies: roleSummary,
              required: requiredYears,
            });

        return {
          criterionId: criterion.id,
          label: criterion.label,
          type: criterion.type,
          status,
          rawScore,
          weight: criterion.weight,
          importance: criterion.importance,
          isKnockout: criterion.isKnockout,
          knockoutFailed: criterion.isKnockout,
          evidence: {
            verbatimSnippet: snippet,
            strength: "demonstrated",
            method: first.method,
            confidence: 85,
            provenance: first.provenance,
            canonicalSkillName: criterion.canonicalName,
            relevantDurationMonths: provenDurationMonths,
            relevantDurationUpperBoundMonths: possibleDurationMonths,
            lastEvidenceDate: profileDuration?.lastEvidenceDate,
            supportingEvidence: supportingEvidenceForRoles(matchingRoles),
          },
          missingReason: possibleDurationMonths >= requiredMonths
            ? evaluationText("skillYearsUnproven", { required: requiredYears, skill: criterion.label })
            : evaluationText("skillYearsMissing", { required: requiredYears, skill: criterion.label, years: possibleYears }),
        };
      }

      // Check if skill was declared in skills section without work tenure
      for (const skill of facts.declaredSkills) {
        for (const token of searchTokens) {
          if (declares(terms, skill.name, token)) {
            const explicitDuration = criterion.conceptId
              ? skillProfiles.profiles.find((profile) => profile.conceptId === criterion.conceptId)?.relevantDuration
              : undefined;
            if (explicitDuration?.exactMonths !== null && explicitDuration?.exactMonths !== undefined && explicitDuration.exactMonths >= requiredMonths) {
              const years = Math.round((explicitDuration.exactMonths / 12) * 10) / 10;
              return {
                criterionId: criterion.id,
                label: criterion.label,
                type: criterion.type,
                status: "met",
                rawScore: 100,
                weight: criterion.weight,
                importance: criterion.importance,
                isKnockout: criterion.isKnockout,
                knockoutFailed: false,
                evidence: {
                  verbatimSnippet: evaluationText("declaredSkillDuration", { skill: skill.name, years }),
                  strength: "declared",
                  method: token.toLowerCase() === criterion.label.toLowerCase() ? "deterministic_exact" : "built_in_alias",
                  confidence: 80,
                  provenance: skill.provenance,
                  canonicalSkillName: criterion.canonicalName,
                  relevantDurationMonths: explicitDuration.exactMonths,
                  relevantDurationUpperBoundMonths: explicitDuration.upperBoundMonths ?? undefined,
                  lastEvidenceDate: explicitDuration.lastEvidenceDate,
                },
                missingReason: null,
              };
            }
            return {
              criterionId: criterion.id,
              label: criterion.label,
              type: criterion.type,
              status: "partially_met",
              rawScore: 40,
              weight: criterion.weight,
              importance: criterion.importance,
              isKnockout: criterion.isKnockout,
              knockoutFailed: criterion.isKnockout,
              evidence: {
                verbatimSnippet: evaluationText("declaredSkillShort", { skill: skill.name, required: requiredYears }),
                strength: "declared",
                method:
                  token.toLowerCase() === criterion.label.toLowerCase()
                    ? "deterministic_exact"
                    : "built_in_alias",
                confidence: 75,
                provenance: skill.provenance,
                canonicalSkillName: criterion.canonicalName,
                relevantDurationMonths: 0,
              },
              missingReason: evaluationText("skillOnlyDeclared", { required: requiredYears, skill: criterion.label }),
            };
          }
        }
      }
    }

    // A2. Standard skill matching (no minimum duration constraint)
    if (matchingRoles.length > 0) {
      const first = matchingRoles[0]!;
      const profileDuration = criterion.conceptId
        ? skillProfiles.profiles.find((profile) => profile.conceptId === criterion.conceptId)?.relevantDuration
        : undefined;
      const relevantDurationMonths =
        profileDuration?.exactMonths ??
        profileDuration?.upperBoundMonths ??
        unionWorkIntervals(matchingRoles.map((m) => m.role));
      const snippet = roleEvidence(first.role, first.snippet);

      return {
        criterionId: criterion.id,
        label: criterion.label,
        type: criterion.type,
        status: "met",
        rawScore: 100, // Demonstrated in work
        weight: criterion.weight,
        importance: criterion.importance,
        isKnockout: criterion.isKnockout,
        knockoutFailed: false,
        evidence: {
          verbatimSnippet: snippet,
          strength: "demonstrated",
          method: first.method,
          confidence: 95,
          provenance: first.provenance,
          canonicalSkillName: criterion.canonicalName,
          relevantDurationMonths,
          relevantDurationUpperBoundMonths: profileDuration?.upperBoundMonths ?? relevantDurationMonths,
          lastEvidenceDate: profileDuration?.lastEvidenceDate,
          supportingEvidence: supportingEvidenceForRoles(matchingRoles),
        },
        missingReason: null,
      };
    }

    // Priority B: Declared in Skills section
    for (const skill of facts.declaredSkills) {
      for (const token of searchTokens) {
        if (declares(terms, skill.name, token)) {
          const method: MatchMethod =
            token.toLowerCase() === criterion.label.toLowerCase()
              ? "deterministic_exact"
              : criterion.recruiterAliases.some((a) => a.toLowerCase() === token.toLowerCase())
              ? "recruiter_alias"
              : "built_in_alias";

          return {
            criterionId: criterion.id,
            label: criterion.label,
            type: criterion.type,
            status: "met",
            rawScore: 80, // Declared presence, meets requirement honestly
            weight: criterion.weight,
            importance: criterion.importance,
            isKnockout: criterion.isKnockout,
            knockoutFailed: false,
            evidence: {
              verbatimSnippet: evaluationText("declaredSkill", { skill: skill.name }),
              strength: "declared",
              method,
              confidence: 85,
              provenance: skill.provenance,
              canonicalSkillName: criterion.canonicalName,
            },
            missingReason: null,
          };
        }
      }
    }

    // Priority C: Application Answers or Profile Skills
    if (additionalContext?.answers) {
      for (const qa of additionalContext.answers) {
        for (const token of searchTokens) {
          if (terms.mentions(qa.answer, token)) {
            return {
              criterionId: criterion.id,
              label: criterion.label,
              type: criterion.type,
              status: "met",
              rawScore: 75,
              weight: criterion.weight,
              importance: criterion.importance,
              isKnockout: criterion.isKnockout,
              knockoutFailed: false,
              evidence: {
                verbatimSnippet: evaluationText("applicationAnswer", { question: qa.question, answer: qa.answer }),
                strength: "declared",
                method: "deterministic_exact",
                confidence: 80,
                provenance: {
                  sourceType: "application_qa",
                  rawText: qa.answer,
                },
                canonicalSkillName: criterion.canonicalName,
              },
              missingReason: null,
            };
          }
        }
      }
    }

    // Related-but-not-equivalent taxonomy hit (§8.4 / C3):
    // broader/narrower/related concepts MUST NOT produce automatic `met` or
    // silent `partially_met` — related evidence is not demonstration.
    const relatedLabels = relatedSkillLabels(criterion.canonicalName ?? criterion.label);
    if (relatedLabels.length > 0) {
      const relatedTokens = relatedLabels
        .flatMap((label) => [label, ...relatedSkillLabels(label)])
        .filter(Boolean);
      const uniqueRelated = [...new Set(relatedTokens)].sort((a, b) => b.length - a.length);
      for (const role of facts.workHistory) {
        for (const ach of role.achievements) {
          for (const token of uniqueRelated) {
            if (
              terms.mentions(ach.text, token) &&
              !terms.negates(ach.text, token) &&
              isRelatedButNotEquivalent(criterion.canonicalName ?? criterion.label, token)
            ) {
              return {
                criterionId: criterion.id,
                label: criterion.label,
                type: criterion.type,
                // Related ≠ equivalent (§8.4): never silent partial credit.
                status: "not_demonstrated",
                rawScore: null,
                weight: criterion.weight,
                importance: criterion.importance,
                isKnockout: criterion.isKnockout,
                knockoutFailed: criterion.isKnockout,
                evidence: null,
                missingReason: evaluationText("relatedSkillInWork", { related: token, skill: criterion.label }),
              };
            }
          }
        }
      }
      for (const skill of facts.declaredSkills) {
        for (const token of uniqueRelated) {
          if (
            declares(terms, skill.name, token) &&
            isRelatedButNotEquivalent(criterion.canonicalName ?? criterion.label, token)
          ) {
            return {
              criterionId: criterion.id,
              label: criterion.label,
              type: criterion.type,
              // Related ≠ equivalent (§8.4): never silent partial credit.
              status: "not_demonstrated",
              rawScore: null,
              weight: criterion.weight,
              importance: criterion.importance,
              isKnockout: criterion.isKnockout,
              knockoutFailed: criterion.isKnockout,
              evidence: null,
              missingReason: evaluationText("relatedSkillDeclared", { related: skill.name, skill: criterion.label }),
            };
          }
        }
      }
    }

    // Not found in any section: try semantic assist before declaring absence.
    // Absence of evidence != failure — and an unverifiable provider claim
    // is absence, not evidence (§2.1, §14.3).
    const assisted = trySemanticAssist(criterion, facts, terms, additionalContext);
    if (assisted) return assisted;

    return {
      criterionId: criterion.id,
      label: criterion.label,
      type: criterion.type,
      status: "not_demonstrated",
      rawScore: null, // Neutral: excluded from score denominator
      weight: criterion.weight,
      importance: criterion.importance,
      isKnockout: criterion.isKnockout,
      knockoutFailed: criterion.isKnockout, // If explicit knockout was unmentioned, it fails gate
      evidence: null,
      missingReason: evaluationText("skillNotFound", { skill: criterion.label }),
    };
  });
}

import type { Flight } from '@/lib/flightlog/types'
import { CERTIFICATE_REQUIREMENTS } from './requirements'
import type { CertificateChecklist, CertificateLevel, EvaluatedRequirement } from './types'

export function evaluateRequirements(
  level: CertificateLevel,
  flights: Flight[],
  currentLevel: CertificateLevel | null,
  levelSetAt: string | null,
  checklist: CertificateChecklist,
): EvaluatedRequirement[] {
  const checked = checklist[level] ?? {}

  return CERTIFICATE_REQUIREMENTS[level].map((requirement) => {
    if (requirement.kind === 'experience') {
      const current = requirement.compute(flights)
      return {
        kind: 'experience',
        id: requirement.id,
        label: requirement.label,
        unit: requirement.unit,
        current,
        threshold: requirement.threshold,
        satisfied: current >= requirement.threshold,
        caveat: requirement.caveat,
      }
    }

    if (requirement.kind === 'tenure') {
      // Only meaningful when the pilot's CURRENT level is the one this gate is measuring time
      // since — there is no recorded history of when an earlier level was held, so evaluating
      // this against any other current level reports "not yet started", not "satisfied".
      const monthsHeld =
        currentLevel === requirement.sinceLevel && levelSetAt !== null
          ? wholeMonthsBetween(new Date(levelSetAt), new Date(Date.now()))
          : null
      return {
        kind: 'tenure',
        id: requirement.id,
        label: requirement.label,
        monthsHeld,
        minMonths: requirement.minMonths,
        satisfied: monthsHeld !== null && monthsHeld >= requirement.minMonths,
      }
    }

    return {
      kind: 'manual',
      id: requirement.id,
      label: requirement.label,
      checked: checked[requirement.id] ?? false,
    }
  })
}

// Clamps to the target month's last day so 31 Jan + 1 month is 29 Feb, not 2 Mar.
function addUTCMonths(date: Date, months: number): Date {
  const targetMonthIndex = date.getUTCMonth() + months
  const lastDayOfTargetMonth = new Date(Date.UTC(date.getUTCFullYear(), targetMonthIndex + 1, 0)).getUTCDate()
  const shifted = new Date(date)
  shifted.setUTCDate(1)
  shifted.setUTCMonth(targetMonthIndex)
  shifted.setUTCDate(Math.min(date.getUTCDate(), lastDayOfTargetMonth))
  return shifted
}

// Floored at 0: levelSetAt is stamped by the DB clock and can sit seconds ahead of the app clock.
function wholeMonthsBetween(start: Date, end: Date): number {
  const monthDelta = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth()
  const months = addUTCMonths(start, monthDelta) > end ? monthDelta - 1 : monthDelta
  return Math.max(0, months)
}

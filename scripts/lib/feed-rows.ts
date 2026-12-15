export type RowInfo = { date: string; pilot: string; hasTrackLink: boolean; trackLabel: string }

const UNTRACKED_LABEL = 'none'
const MONTH_PREFIXES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DISPLAY_DATE = /^(?:(\d{1,2})\s+)?(?:([A-Za-z]{3,})\s+)?(\d{4})$/

// Playwright serializes only this function's source into the page, so the body must not touch
// module scope (hence the repeated 'View track' literal) and must use only anonymous inline
// callbacks, since tsx may wrap a named inner function in a helper the page lacks.
// FeedEntryRow shows a track as <span>View track</span> in the sixth cell, with no anchor, and
// puts the optional "New" badge in the first cell before the date text node.
export function readRows(root: ParentNode): RowInfo[] {
  const bodyRows = [...root.querySelectorAll('table tbody tr')]
  return bodyRows.map((row) => {
    const cells = row.querySelectorAll('td')
    const trackLabel = cells[5]?.textContent?.trim() ?? ''
    return {
      date: cells[0]?.lastChild?.textContent?.trim() ?? '',
      pilot: cells[1]?.textContent?.trim() ?? '',
      hasTrackLink: trackLabel === 'View track',
      trackLabel,
    }
  })
}

// An empty feed is not "every row is untracked": that reading passes whatever the page rendered.
export function everyRowIsUntracked(rows: RowInfo[]): boolean {
  return rows.length > 0 && rows.every((row) => row.trackLabel === UNTRACKED_LABEL)
}

// "5 Sept 2026" -> "2026-09-05"; flightlog.org placeholders "May 2026" and "2026" keep 00 for the
// missing parts, so they sort after real dates of the same month or year. Null when unparseable.
function toSortableDate(displayDate: string): string | null {
  const match = DISPLAY_DATE.exec(displayDate)
  if (!match) return null
  const [, day, monthName, year] = match
  const month = monthName ? MONTH_PREFIXES.indexOf(monthName.slice(0, 3).toLowerCase()) + 1 : 0
  if (monthName && month === 0) return null
  return `${year}-${String(month).padStart(2, '0')}-${(day ?? '00').padStart(2, '0')}`
}

export function areRowsNewestFirst(rows: RowInfo[]): boolean {
  if (rows.length === 0) return false
  const keys = rows.map((row) => toSortableDate(row.date))
  return keys.every((key, index) => key !== null && (index === 0 || key <= (keys[index - 1] as string)))
}

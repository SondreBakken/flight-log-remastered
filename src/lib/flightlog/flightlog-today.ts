// flightlog.org publishes bare calendar dates, written as Norwegian local days. "Today" has to
// be read in that zone: UTC is 1 to 2 h behind Oslo, so around local midnight a same-day flight
// would otherwise compare as future-dated.
export function todayInFlightlogTimezone(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(new Date())
}

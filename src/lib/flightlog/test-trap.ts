// A flightlog.org honeypot anchor, as parser tests append it to a cell to prove the parser ignores it.
export function trap(href = '/resources/ab12'): string {
  return `<a href='${href}' class='hp-nav' rel='nofollow' data-trap='1'>Resources</a>`
}

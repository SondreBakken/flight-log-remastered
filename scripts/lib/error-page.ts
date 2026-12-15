// Playwright serializes only this function's source into the page, so the body must not touch
// module scope and must use only anonymous inline callbacks, since tsx may wrap a named inner
// function in a helper the page lacks. Matches the h2 by exact text because the heading is a
// prefix of inline action errors that can sit in body text, such as a user's comment.
export function hasErrorPageHeading(root: ParentNode, heading: string): boolean {
  return [...root.querySelectorAll('h2')].some((h2) => h2.textContent?.trim() === heading)
}

// MapLibre draws every site once per world copy (default `renderWorldCopies`), but a feature
// always carries its canonical longitude. A popup opened at that longitude lands on a copy the
// pilot did not click.
export function nearestWorldCopy([lng, lat]: [number, number], clickedLng: number): [number, number] {
  let shifted = lng
  while (clickedLng - shifted > 180) shifted += 360
  while (shifted - clickedLng > 180) shifted -= 360
  return [shifted, lat]
}

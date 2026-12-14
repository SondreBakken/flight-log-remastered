// The text the flown-sites section settles on, one alternative per state of
// browse-flown-sites-map: loaded (the summary line), no-flights and error. Shared by every wait
// in verify-flown-sites.mts so the singular and plural summary cannot drift apart.
export const FLOWN_SITES_SETTLED_TEXT = /sites? mapped|flown sites will appear|could not be loaded/

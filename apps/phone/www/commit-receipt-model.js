/**
 * The co-author badge shown after a commit Iris made: the Iris logo, then "Co-authored by Iris". It is empty when Iris is
 * not one of the commit's co-authors. Only fixed text is built here, so nothing from the commit enters the markup.
 */
export const IRIS_CO_AUTHOR = "Iris";

export function coAuthorBadgeHtml(coAuthors, logoSrc = "icon-512.png") {
  const list = Array.isArray(coAuthors) ? coAuthors : [];
  if (!list.includes(IRIS_CO_AUTHOR)) return "";
  return (
    `<span class="coAuthorBadge"><img class="coAuthorLogo" src="${logoSrc}" alt="" width="18" height="18">` +
    `<span>Co-authored by <b>${IRIS_CO_AUTHOR}</b></span></span>`
  );
}

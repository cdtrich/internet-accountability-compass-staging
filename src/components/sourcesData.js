// Shared by the Resources page and the Directions page, so both dedupe,
// normalise and search the sources in exactly the same way.

const TYPE_PREFIX = /^[⌕¶⚑]\s*/;

/**
 * Normalise type labels, drop duplicates and sort.
 * pillar_txt is part of the key: without it, a source listed under two
 * directions collapses to one row and the direction filter drops it.
 */
export function prepareSources(raw) {
  const key = (d) =>
    `${d.NAME_ENGL}|${d.pillar_txt}|${d.url || `${d.title}|${d.publisher}`}`;
  const seen = new Set();
  return raw
    .map((d) => ({ ...d, type: String(d.type ?? "").replace(TYPE_PREFIX, "") }))
    .filter((d) => !seen.has(key(d)) && seen.add(key(d)))
    .sort(
      (a, b) =>
        a.NAME_ENGL.localeCompare(b.NAME_ENGL) ||
        String(a.title).localeCompare(String(b.title)),
    );
}

/**
 * Keyword search over title, publisher and the (optional) keywords column.
 * q must already be trimmed and lower-cased. The keywords column is searched
 * but never displayed (see sourcesTable.js).
 */
export function matchesKeyword(d, q) {
  if (!q) return true;
  const keywords = d.keywords && d.keywords !== "NA" ? d.keywords : "";
  return `${d.title ?? ""} ${d.publisher ?? ""} ${keywords}`
    .toLowerCase()
    .includes(q);
}

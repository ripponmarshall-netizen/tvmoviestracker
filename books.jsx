/* books.jsx — books saved before v2.6.0, when the app stopped tracking
   them. Nothing on screen shows or counts them, but they stay in the list
   (kind "book"), so they keep syncing and go into every backup: nothing
   you saved is lost, on the device or online. App hands every screen only
   shows and movies, and anything that replaces, clears or restores the list
   goes through keepBooks. */
const isBook = (i) => i?.kind === "book";

/* keepBooks — `next` as the new list, with the books exactly as they are
   in `now`, plus any `next` has that `now` lost. Pure. */
function keepBooks(next, now) {
  const books = now.filter(isBook), have = new Set(books.map((b) => b.id));
  return [...next.filter((i) => !isBook(i)), ...books, ...next.filter((i) => isBook(i) && !have.has(i.id))];
}

/* ============ Fields ============ */
const cleanIsbn = (s) => {
  const d = String(s ?? "").toUpperCase().replace(/[^0-9X]/g, "");
  return /^(\d{9}[\dX]|\d{13})$/.test(d) ? d : "";
};
const cleanOlKey = (s) => (/^\/works\/OL\d+W$/.test(String(s ?? "")) ? String(s) : "");

/* bookFields — a book's own fields, for normaliseItem (app.jsx), so none
   is dropped on the way through: the last page read and the total, its Open
   Library work and cover, and when it was finished. */
function bookFields(x) {
  const pages = clampInt(x.pages ?? 0, 0, 99999);
  return {
    author: cleanText(String(x.author ?? "").trim(), 200),
    pages,
    page: clampInt(x.page ?? 0, 0, pages || 99999),
    olKey: cleanOlKey(x.olKey),
    cover: Number.isInteger(x.cover) && x.cover > 0 ? x.cover : null,
    isbn: cleanIsbn(x.isbn),
    finished: cleanTime(x.finished, ""),
  };
}

/* A header row from a Goodreads or StoryGraph export, which the CSV import
   turns away: its rows would come in as shows and movies. */
function looksLikeBookCsv(row) {
  const hs = new Set((row || []).map((h) => String(h ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")));
  return hs.has("exclusiveshelf") || hs.has("readstatus") || hs.has("isbnuid") || (hs.has("isbn13") && hs.has("author"));
}

Object.assign(window, { isBook, keepBooks, bookFields, looksLikeBookCsv });

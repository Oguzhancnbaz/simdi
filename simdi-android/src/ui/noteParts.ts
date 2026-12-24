export interface NotePart {
  text: string;
  href?: string;
}

const WEB = String.raw`(?:https?:\/\/|www\.)[^\s<>"]+`;
const EMAIL = String.raw`[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+`;
/** 0 veya + ile başlayan numaralar; sipariş ve kapı numaraları karışmasın. */
const PHONE = String.raw`(?<![\d\p{L}+])(?:\+\d{1,3}[ -]?|0[ -]?)\(?\d{3}\)?[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}(?!\d)`;
const LINKS = new RegExp(`(?<url>${WEB})|(?<email>${EMAIL})|(?<phone>${PHONE})`, 'giu');

/** Notu düz metin ve dokunulabilir parçalara ayırır; parçalar birleşince not aynen çıkar. */
export function splitNote(note: string): NotePart[] {
  const parts: NotePart[] = [];
  let last = 0;
  for (const match of note.matchAll(LINKS)) {
    const { url, email } = match.groups ?? {};
    const text = url ? url.replace(/[.,;:!?)\]}'’]+$/u, '') : match[0];
    const href = url
      ? /^https?:/i.test(text)
        ? text
        : `https://${text}`
      : email
        ? `mailto:${text}`
        : `tel:${text.replace(/[^\d+]/g, '')}`;
    if (match.index > last) parts.push({ text: note.slice(last, match.index) });
    parts.push({ text, href });
    last = match.index + text.length;
  }
  if (last < note.length) parts.push({ text: note.slice(last) });
  return parts;
}

/**
 * Kaptan adı süzgeci (D-64, App Store 1.2): sıralamada görünen adlarda küfür, hakaret ve kişisel bilgi olmasın.
 * İstemci ve sunucu aynı listeyi kullanır. Harf benzeri rakamlar ve Türkçe karakterler sadeleştirilerek aranır.
 */
const BAD = [
  // Türkçe
  'amk', 'aq', 'orospu', 'oruspu', 'sik', 'siktir', 'yarrak', 'yarak', 'amcik', 'amina', 'pic', 'pezevenk', 'gavat', 'kahpe', 'got', 'gotveren', 'ibne', 'puşt', 'pust', 'kaltak', 'surtuk', 'serefsiz', 'ananı', 'anani', 'bok', 'mal', 'gerizekali', 'salak', 'aptal',
  // English
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut', 'nigg', 'fag', 'retard', 'rape', 'nazi', 'hitler', 'porn', 'sex', 'asshole', 'bastard',
];
/** Yalnız tam kelime olarak yasak (başka kelimelerin içinde geçebilen kısa kökler). */
const WHOLE = new Set(['aq', 'amk', 'sik', 'pic', 'got', 'bok', 'mal', 'sex', 'dick', 'cock', 'fag', 'nazi']);

export function normalizeName(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/\$/g, 's').replace(/@/g, 'a');
}

export type NameProblem = 'short' | 'long' | 'chars' | 'bad' | 'contact';

export function checkName(raw: string): NameProblem | null {
  const s = raw.trim();
  if (s.length < 2) return 'short';
  if (s.length > 16) return 'long';
  if (!/^[\p{L}\p{M}\p{N} ._\-']+$/u.test(s)) return 'chars';
  // telefon numarası / e-posta / bağlantı
  if (/\d{6,}/.test(s.replace(/[ .-]/g, '')) || /@|www|http|\.com/i.test(s)) return 'contact';
  const n = normalizeName(s);
  const words = n.split(/[^a-z]+/).filter(Boolean);
  const squashed = n.replace(/[^a-z]/g, '');
  for (const b0 of BAD) {
    const b = normalizeName(b0);
    if (WHOLE.has(b) ? words.includes(b) : squashed.includes(b)) return 'bad';
  }
  return null;
}

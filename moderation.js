// A simple filter for offensive words in posts and comments (Arabic and English).
// It runs before anything is published; members can still block and report.

const AR_WORDS = [
  'كس', 'كسمك', 'كسختك', 'كسامك', 'زب', 'زبي', 'زبر', 'شرموط', 'شرموطه', 'شراميط',
  'قحبه', 'قحاب', 'منيوك', 'منيوكه', 'منيك', 'نيك', 'انيك', 'ينيك', 'نيكه', 'عرص', 'معرص',
  'خول', 'لوطي', 'طيز', 'متناك', 'متناكه', 'ديوث', 'كلبه', 'يلعن', 'وسخه', 'حقير', 'حقيره',
];
const AR_PHRASES = ['ابن الكلب', 'بنت الكلب', 'يا كلب', 'ابن الحرام', 'بنت الحرام', 'ابن القحبه', 'الله يلعنك'];
const EN_STEMS = ['fuck', 'motherf', 'nigger', 'nigga', 'faggot'];
const EN_SINGLE = ['fuck', 'whore', 'slut'];
const EN_WORDS = ['cunt', 'cunts', 'whores', 'sluts', 'shit', 'bitch', 'bitches', 'dick', 'pussy', 'asshole', 'bastard', 'retard', 'fag', 'twat', 'wanker'];

// Removes Arabic marks and evens out letter forms so spellings match.
function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')   // harakat and tatweel
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/(.)\1{2,}/g, '$1$1');                 // "fuuuuck" -> "fuuck"
}

const AR_SET = new Set(AR_WORDS.map(normalize));
const AR_PREFIXES = ['', 'ال', 'و', 'وال', 'يا', 'يال', 'ب', 'بال', 'ف', 'فال', 'ل', 'لل'];

export function hasOffensiveWords(text) {
  const n = normalize(text);
  if (!n.trim()) return false;
  if (AR_PHRASES.some(p => n.includes(normalize(p)))) return true;
  const collapsed = n.replace(/[^a-z]/g, '');
  if (EN_STEMS.some(s => collapsed.includes(s) || n.includes(s))) return true;
  const single = collapsed.replace(/(.)\1+/g, '$1');
  if (EN_SINGLE.some(s => single.includes(s))) return true;
  const tokens = n.split(/[^a-z\u0621-\u064A]+/).filter(Boolean);
  for (const tok of tokens) {
    if (EN_WORDS.includes(tok)) return true;
    for (const pre of AR_PREFIXES) {
      if (tok.startsWith(pre) && AR_SET.has(tok.slice(pre.length))) return true;
    }
  }
  return false;
}

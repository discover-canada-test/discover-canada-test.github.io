// Russian numbers -> words for the speech text, in the right case:
// "в 1867 году" -> "в тысяча восемьсот шестьдесят седьмом году", "от 18 до 54 лет" -> "от восемнадцати до пятидесяти четырёх лет".
// Speech engines read bare digits without agreement. Only the text sent to the voice changes; the screen keeps the digits.

type Case = 'nom' | 'gen' | 'dat' | 'acc' | 'ins' | 'prep';
type Gender = 'm' | 'f' | 'n' | 'pl';
const CI: Record<Case, number> = { nom: 0, gen: 1, dat: 2, acc: 3, ins: 4, prep: 5 };

export interface Edit { start: number; end: number; text: string }

// ---------- cardinals ----------

const soft = (nom: string, stem: string) => [nom, stem + 'и', stem + 'и', nom, stem + 'ью', stem + 'и'];
const tensSoft = (nom: string, gen: string, ins: string) => [nom, gen, gen, nom, ins, gen];
const CARD: Record<number, string[]> = {
  0: ['ноль', 'ноля', 'нолю', 'ноль', 'нолём', 'ноле'],
  1: ['один', 'одного', 'одному', 'один', 'одним', 'одном'],
  2: ['два', 'двух', 'двум', 'два', 'двумя', 'двух'],
  3: ['три', 'трёх', 'трём', 'три', 'тремя', 'трёх'],
  4: ['четыре', 'четырёх', 'четырём', 'четыре', 'четырьмя', 'четырёх'],
  5: soft('пять', 'пят'),
  6: soft('шесть', 'шест'),
  7: soft('семь', 'сем'),
  8: ['восемь', 'восьми', 'восьми', 'восемь', 'восемью', 'восьми'],
  9: soft('девять', 'девят'),
  10: soft('десять', 'десят'),
  11: soft('одиннадцать', 'одиннадцат'),
  12: soft('двенадцать', 'двенадцат'),
  13: soft('тринадцать', 'тринадцат'),
  14: soft('четырнадцать', 'четырнадцат'),
  15: soft('пятнадцать', 'пятнадцат'),
  16: soft('шестнадцать', 'шестнадцат'),
  17: soft('семнадцать', 'семнадцат'),
  18: soft('восемнадцать', 'восемнадцат'),
  19: soft('девятнадцать', 'девятнадцат'),
  20: soft('двадцать', 'двадцат'),
  30: soft('тридцать', 'тридцат'),
  40: ['сорок', 'сорока', 'сорока', 'сорок', 'сорока', 'сорока'],
  50: tensSoft('пятьдесят', 'пятидесяти', 'пятьюдесятью'),
  60: tensSoft('шестьдесят', 'шестидесяти', 'шестьюдесятью'),
  70: tensSoft('семьдесят', 'семидесяти', 'семьюдесятью'),
  80: tensSoft('восемьдесят', 'восьмидесяти', 'восемьюдесятью'),
  90: ['девяносто', 'девяноста', 'девяноста', 'девяносто', 'девяноста', 'девяноста'],
  100: ['сто', 'ста', 'ста', 'сто', 'ста', 'ста'],
  200: ['двести', 'двухсот', 'двумстам', 'двести', 'двумястами', 'двухстах'],
  300: ['триста', 'трёхсот', 'трёмстам', 'триста', 'тремястами', 'трёхстах'],
  400: ['четыреста', 'четырёхсот', 'четырёмстам', 'четыреста', 'четырьмястами', 'четырёхстах'],
  500: ['пятьсот', 'пятисот', 'пятистам', 'пятьсот', 'пятьюстами', 'пятистах'],
  600: ['шестьсот', 'шестисот', 'шестистам', 'шестьсот', 'шестьюстами', 'шестистах'],
  700: ['семьсот', 'семисот', 'семистам', 'семьсот', 'семьюстами', 'семистах'],
  800: ['восемьсот', 'восьмисот', 'восьмистам', 'восемьсот', 'восьмьюстами', 'восьмистах'],
  900: ['девятьсот', 'девятисот', 'девятистам', 'девятьсот', 'девятьюстами', 'девятистах'],
};
const ONE_F = ['одна', 'одной', 'одной', 'одну', 'одной', 'одной'];
const ONE_N = ['одно', 'одного', 'одному', 'одно', 'одним', 'одном'];
const TWO_F = ['две', 'двух', 'двум', 'две', 'двумя', 'двух'];

function under1000(n: number, c: Case, g: Gender): string[] {
  const out: string[] = [];
  const h = Math.floor(n / 100) * 100;
  if (h) out.push(CARD[h][CI[c]]);
  let r = n % 100;
  if (r >= 20) {
    out.push(CARD[r - (r % 10)][CI[c]]);
    r %= 10;
  }
  if (r) {
    if (r === 1 && g === 'f') out.push(ONE_F[CI[c]]);
    else if (r === 1 && g === 'n') out.push(ONE_N[CI[c]]);
    else if (r === 2 && g === 'f') out.push(TWO_F[CI[c]]);
    else out.push(CARD[r][CI[c]]);
  }
  if (!n) out.push(CARD[0][CI[c]]);
  return out;
}

function thousandWord(k: number, c: Case): string {
  const t = k % 100;
  const u = k % 10;
  const one = (t < 10 || t > 20) && u === 1;
  const few = (t < 10 || t > 20) && u >= 2 && u <= 4;
  switch (c) {
    case 'nom':
    case 'acc':
      return one ? (c === 'acc' ? 'тысячу' : 'тысяча') : few ? 'тысячи' : 'тысяч';
    case 'gen':
      return one ? 'тысячи' : 'тысяч';
    case 'dat':
      return one ? 'тысяче' : 'тысячам';
    case 'ins':
      return one ? 'тысячей' : 'тысячами';
    default:
      return one ? 'тысяче' : 'тысячах';
  }
}

export function cardinal(n: number, c: Case = 'nom', g: Gender = 'm'): string {
  if (n >= 1_000_000 || n < 0 || !Number.isInteger(n)) return String(n);
  const out: string[] = [];
  const k = Math.floor(n / 1000);
  const r = n % 1000;
  if (k) {
    if (k !== 1) out.push(...under1000(k, c, 'f'));
    out.push(thousandWord(k, c));
  }
  if (r || !k) out.push(...under1000(r, c, g));
  return out.join(' ');
}

// ---------- ordinals ----------

const ORD: Record<number, string> = {
  1: 'перв', 2: 'втор', 3: 'трет', 4: 'четвёрт', 5: 'пят', 6: 'шест', 7: 'седьм', 8: 'восьм', 9: 'девят',
  10: 'десят', 11: 'одиннадцат', 12: 'двенадцат', 13: 'тринадцат', 14: 'четырнадцат', 15: 'пятнадцат',
  16: 'шестнадцат', 17: 'семнадцат', 18: 'восемнадцат', 19: 'девятнадцат', 20: 'двадцат', 30: 'тридцат',
  40: 'сороков', 50: 'пятидесят', 60: 'шестидесят', 70: 'семидесят', 80: 'восьмидесят', 90: 'девяност',
  100: 'сот', 200: 'двухсот', 300: 'трёхсот', 400: 'четырёхсот', 500: 'пятисот', 600: 'шестисот',
  700: 'семисот', 800: 'восьмисот', 900: 'девятисот',
};
const STRESSED = new Set([2, 6, 7, 8, 40]);
const ADJ: Record<Gender, string[]> = {
  m: ['ый', 'ого', 'ому', 'ый', 'ым', 'ом'],
  f: ['ая', 'ой', 'ой', 'ую', 'ой', 'ой'],
  n: ['ое', 'ого', 'ому', 'ое', 'ым', 'ом'],
  pl: ['ые', 'ых', 'ым', 'ые', 'ыми', 'ых'],
};
const THIRD: Record<Gender, string[]> = {
  m: ['третий', 'третьего', 'третьему', 'третий', 'третьим', 'третьем'],
  f: ['третья', 'третьей', 'третьей', 'третью', 'третьей', 'третьей'],
  n: ['третье', 'третьего', 'третьему', 'третье', 'третьим', 'третьем'],
  pl: ['третьи', 'третьих', 'третьим', 'третьи', 'третьими', 'третьих'],
};

function ordWord(stem: string, key: number, c: Case, g: Gender): string {
  if (key === 3) return THIRD[g][CI[c]];
  let e = ADJ[g][CI[c]];
  if (g === 'm' && (c === 'nom' || c === 'acc') && STRESSED.has(key)) e = 'ой';
  return stem + e;
}

export function ordinal(n: number, c: Case = 'nom', g: Gender = 'm'): string {
  if (n <= 0 || n >= 1_000_000 || !Number.isInteger(n)) return String(n);
  if (n % 1000 === 0) {
    const k = n / 1000;
    const pre = k === 1 ? '' : cardinal(k, 'gen').replace(/\s+/g, '').replace(/^одного/, 'одно');
    return ordWord(pre + 'тысячн', 0, c, g);
  }
  const r100 = n % 100;
  let last: number;
  if (r100 === 0) last = n % 1000;
  else if (r100 < 20 || r100 % 10 === 0) last = r100;
  else last = r100 % 10;
  const rest = n - last;
  return (rest ? cardinal(rest) + ' ' : '') + ordWord(ORD[last], last, c, g);
}

// ---------- context ----------

const MONTHS = /^(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)$/;
const YEAR: Record<string, [Case, Gender]> = {
  год: ['nom', 'm'], года: ['gen', 'm'], году: ['prep', 'm'], годом: ['ins', 'm'],
  годы: ['nom', 'pl'], годов: ['gen', 'pl'], годам: ['dat', 'pl'], годами: ['ins', 'pl'], годах: ['prep', 'pl'],
};
const CENTURY: Record<string, [Case, Gender]> = {
  век: ['nom', 'm'], века: ['gen', 'm'], веку: ['dat', 'm'], веком: ['ins', 'm'], веке: ['prep', 'm'],
  веков: ['gen', 'm'], векам: ['dat', 'm'], веках: ['prep', 'm'],
};
const GEN_PREP = new Set(['от', 'до', 'из', 'около', 'без', 'для', 'у', 'после', 'кроме', 'более', 'менее', 'свыше', 'возрасте', 'протяжении', 'течение', 'среди', 'против', 'с', 'со', 'начала', 'конца', 'середины']);
/** Words after which a quantity stands in the genitive: "потомки восьми тысяч", "достигла двадцати семи процентов". */
const GEN_WORDS = new Set(['чем', 'старше', 'младше', 'потомки', 'потомков', 'мнением', 'мнение', 'достигла', 'достиг', 'достигло', 'достигли', 'достигает', 'достигают', 'ежегодно', 'каждый']);
/** Verbs whose object is in the accusative: "потеряв … тысячу ранеными". */
const ACC_WORDS = new Set(['потеряв', 'потеряли', 'потерял', 'потеряла']);
const INS_PREP = new Set(['перед', 'над', 'под', 'между']);
const LOC_PREP = new Set(['в', 'во', 'о', 'об', 'при', 'на']);
const DAT_PREP = new Set(['к', 'ко']);
const FEM_NOUN = /^(провинци|территори|стран|палат|войн|недел|минут|секунд|част|сотн|мил[ьяи]|групп|общин|наци|церкв|колони|семь|женщин|книг|школ|рот|дивизи|бригад)/;

/** Case of a quantity from the word before it (and, for в/на/по, the noun after it). */
function caseBefore(prev: string, next: string): Case {
  if ((prev === 'с' || prev === 'со') && /(ами|ями)$/.test(next)) return 'ins';
  if (GEN_PREP.has(prev) || GEN_WORDS.has(prev)) return 'gen';
  if (ACC_WORDS.has(prev)) return 'acc';
  if (DAT_PREP.has(prev)) return 'dat';
  if (LOC_PREP.has(prev)) return /(ах|ях)$/.test(next) ? 'prep' : 'nom';
  if (prev === 'по') return /(ам|ям)$/.test(next) ? 'dat' : 'nom';
  if (prev === 'между') return 'ins';
  return 'nom';
}

function yearCase(prev: string): Case {
  if (GEN_PREP.has(prev)) return 'gen';
  if (DAT_PREP.has(prev)) return 'dat';
  if (prev === 'в' || prev === 'во' || prev === 'о' || prev === 'при') return 'prep';
  if (prev === 'между') return 'ins';
  return 'nom';
}

/** "процент" agreeing with the number. */
function percentWord(n: number, c: Case): string {
  const t = n % 100;
  const u = n % 10;
  const one = (t < 10 || t > 20) && u === 1;
  const few = (t < 10 || t > 20) && u >= 2 && u <= 4;
  if (c === 'nom' || c === 'acc') return one ? 'процент' : few ? 'процента' : 'процентов';
  if (c === 'gen') return one ? 'процента' : 'процентов';
  if (c === 'dat') return one ? 'проценту' : 'процентам';
  if (c === 'ins') return one ? 'процентом' : 'процентами';
  return one ? 'проценте' : 'процентах';
}
function kmWord(n: number, c: Case): string {
  const t = n % 100;
  const u = n % 10;
  const one = (t < 10 || t > 20) && u === 1;
  const few = (t < 10 || t > 20) && u >= 2 && u <= 4;
  if (c === 'nom' || c === 'acc') return one ? 'километр' : few ? 'километра' : 'километров';
  if (c === 'gen') return one ? 'километра' : 'километров';
  return 'километрах';
}

/** Ordinal endings written after a hyphen: 23-й, 11-го, 431-я, 26-м … */
function suffixForm(suf: string, next: string): [Case, Gender] | null {
  switch (suf) {
    case 'й': case 'ый': case 'ой': case 'ий': return ['nom', 'm'];
    case 'я': case 'ая': case 'ья': return ['nom', 'f'];
    case 'е': case 'ое': case 'ье': return ['nom', 'n'];
    case 'го': case 'ого': return ['gen', 'm'];
    case 'му': case 'ому': return ['dat', 'm'];
    case 'м': case 'ым': case 'ом': return /(ом|ем|ым|им)$/.test(next) ? ['ins', 'm'] : ['prep', 'm'];
    case 'ю': case 'ую': return ['acc', 'f'];
    case 'х': case 'ых': return ['gen', 'pl'];
    case 'ми': case 'ыми': return ['ins', 'pl'];
    default: return null;
  }
}

const NAMES_M = /^(Георг|Эдуард|Генрих|Карл|Яков|Вильгельм|Людовик|Франциск|Иоанн|Пий|Ричард)(а|у|ом|е)?$/;
const NAMES_F = /^(Елизавет|Виктори|Мари|Анн)(а|я|ы|и|е|у|ю|ой|ей)$/;
const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
function roman(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN[s[i]];
    const w = ROMAN[s[i + 1]] ?? 0;
    n += v < w ? -v : v;
  }
  return n;
}

const NUM = /(\d{1,3}(?:[  ]\d{3})+|\d+)(?:,(\d+))?(?:-([а-яё]+))?/gy;
const WORD_BEFORE = /([\p{L}]+)[^\p{L}\d]*$/u;

function wordAfter(s: string, i: number): string {
  const m = /^[\s  ]*([\p{L}.%]+)/u.exec(s.slice(i));
  return m ? m[1].toLowerCase() : '';
}

/** Find a century/year noun a few words ahead (for "в конце XVII — начале XVIII века", "с 1867 по 1873 год"). */
function nounAhead(s: string, i: number, table: Record<string, [Case, Gender]>): [Case, Gender] | null {
  const words = s.slice(i).split(/[\s  —–,]+/).filter(Boolean).slice(0, 5);
  for (const w of words) {
    const k = w.toLowerCase().replace(/[^\p{L}]/gu, '');
    if (table[k]) return table[k];
    if (/[.;:!?]$/.test(w)) break;
  }
  return null;
}

/** Edits that replace the numbers of a Russian sentence with words. */
export function ruNumberEdits(s: string): Edit[] {
  const edits: Edit[] = [];
  // Roman numerals: centuries and monarchs.
  for (const m of s.matchAll(/(?<![\p{L}\d])([IVXLC]+)(?![\p{L}\d])/gu)) {
    const val = roman(m[1]);
    const before = s.slice(0, m.index!);
    const prevRaw = WORD_BEFORE.exec(before)?.[1] ?? '';
    const after = m.index! + m[0].length;
    const cent = nounAhead(s, after, CENTURY);
    let text: string | null = null;
    if (cent) text = ordinal(val, cent[0], 'm');
    else if (NAMES_M.test(prevRaw)) {
      const e = NAMES_M.exec(prevRaw)![2] ?? '';
      const c: Case = e === 'а' ? 'gen' : e === 'у' ? 'dat' : e === 'ом' ? 'ins' : e === 'е' ? 'prep' : 'nom';
      text = ordinal(val, c, 'm').replace(/^./, (x) => x.toUpperCase());
    } else if (NAMES_F.test(prevRaw)) {
      const e = NAMES_F.exec(prevRaw)![2];
      const c: Case = e === 'а' || e === 'я' ? 'nom' : e === 'у' || e === 'ю' ? 'acc' : e === 'ой' || e === 'ей' ? 'ins' : 'gen';
      text = ordinal(val, c, 'f').replace(/^./, (x) => x.toUpperCase());
    }
    if (text) edits.push({ start: m.index!, end: after, text });
  }

  for (const m of s.matchAll(/(?<!\d)(\d)-(\d{3})-(\d{3})-(\d{2})(\d{2})(?!\d)/g)) {
    const g = [m[1], m[2], m[3], m[4], m[5]].map((x) => (x.length > 1 && x[0] === '0' ? 'ноль ' : '') + cardinal(Number(x)));
    edits.push({ start: m.index!, end: m.index! + m[0].length, text: g.join(', ') });
  }
  for (const m of s.matchAll(/Канадарм2/g)) edits.push({ start: m.index! + 8, end: m.index! + 9, text: '-два' });
  const taken = (k: number) => edits.some((e) => k >= e.start && k < e.end);
  let lastCase: Case | null = null;
  let i = 0;
  while (i < s.length) {
    if (taken(i)) {
      i++;
      continue;
    }
    const ch = s[i];
    if (!(ch >= '0' && ch <= '9') || (i > 0 && /[\p{L}\d]/u.test(s[i - 1]))) {
      i++;
      continue;
    }
    NUM.lastIndex = i;
    const m = NUM.exec(s);
    if (!m) {
      i++;
      continue;
    }
    const start = i;
    let end = i + m[0].length;
    const n = Number(m[1].replace(/[  ]/g, ''));
    const frac = m[2];
    const suf = m[3] ?? '';
    const before = s.slice(0, start);
    const prevRaw = WORD_BEFORE.exec(before)?.[1] ?? '';
    const prev = /[—:(;]\s*$/.test(before) || !before.trim() ? '' : prevRaw.toLowerCase();
    // range: 1899–1902, 1990-1995
    const rng = /^\s*[–-]\s*(\d+)(?:-([а-яё]+))?/.exec(s.slice(end));
    const tailAt = rng ? end + rng[0].length : end;
    const next = wordAfter(s, tailAt);
    const next2 = (s.slice(tailAt).match(/[\p{L}]+/gu) ?? []).slice(0, 2).map((w) => w.toLowerCase());
    const nounNext = next2.find((w) => /(ах|ях|ами|ями)$/.test(w)) ?? next;
    const rawNext = s.slice(tailAt).replace(/^[\s  ]+/, '');
    i = tailAt;

    const put = (a: number, b: number, text: string) => edits.push({ start: a, end: b, text });
    const both = (f: (v: number) => string) => {
      put(start, end, f(n));
      if (rng) {
        const a = end + rng[0].indexOf(rng[1]);
        put(a, a + rng[1].length + (rng[2] ? rng[2].length + 1 : 0), f(Number(rng[1])));
      }
    };

    // decimal: 11,5 миллиона -> одиннадцать с половиной миллиона
    if (frac) {
      const f = Number(frac);
      const whole = n % 10 === 1 && n % 100 !== 11 ? `${cardinal(n, 'nom', 'f')} целая` : `${cardinal(n, 'nom', 'f')} целых`;
      const part = frac.length === 1 ? (f === 1 ? 'десятая' : 'десятых') : f % 10 === 1 && f % 100 !== 11 ? 'сотая' : 'сотых';
      put(start, end, frac === '5' ? `${cardinal(n)} с половиной` : `${whole} ${cardinal(f, 'nom', 'f')} ${part}`);
      continue;
    }
    // ordinal endings and compound adjectives after a hyphen (a decade is 1990-х, 1550-м годам)
    const nextClean = next.replace(/[.,;:!?)]+$/, '');
    const decade = /^(х|е|м|ми)$/.test(suf) && (n >= 1000 || !!YEAR[nextClean]);
    if (suf && !decade) {
      const form = suffixForm(suf, next);
      if (form) put(start, end, ordinal(n, form[0], form[1]));
      else put(start, end, (n === 100 ? 'сто' : cardinal(n, 'gen').replace(/\s+/g, '')) + suf); // 800-летнюю -> восьмисотлетнюю
      continue;
    }
    // years and decades
    const yr = YEAR[nextClean];
    if (yr && !decade && n < 1000 && nextClean === 'года' && (prev === 'возрасте' || GEN_PREP.has(prev))) {
      // "в возрасте 21 года" -> двадцати одного года
      const c = GEN_PREP.has(prev) || prev === 'возрасте' ? 'gen' : caseBefore(prev, nounNext);
      both((v) => cardinal(v, c));
      continue;
    }
    if (yr || decade) {
      let c: Case;
      let g: Gender;
      if (yr) {
        [c, g] = yr;
        if (c === 'prep' && g === 'm' && DAT_PREP.has(prev)) c = 'dat';
        if (c === 'nom' && g === 'm' && (prev === 'по' || prev === 'на' || prev === 'за' || prev === 'в')) c = 'acc';
        if (suf) g = 'pl';
      } else {
        g = 'pl';
        c = suf === 'е' ? 'nom' : suf === 'м' ? 'dat' : suf === 'ми' ? 'ins' : LOC_PREP.has(prev) ? 'prep' : 'gen';
      }
      // a decade without a noun reads as the plural ordinal; with "-х" before "годах"/"годов" the noun gives the case
      if (suf) {
        put(start, end, ordinal(n, c, 'pl'));
        if (rng) {
          const a = end + rng[0].indexOf(rng[1]);
          put(a, a + rng[1].length + (rng[2] ? rng[2].length + 1 : 0), ordinal(Number(rng[1]), c, 'pl'));
        }
      } else both((v) => ordinal(v, c, 'm')); // "в 1935–1940 годах": each year is a singular ordinal
      continue;
    }
    if (/^г\.?$/.test(next)) {
      const c = yearCase(prev);
      const gi = s.indexOf('г', tailAt);
      const gEnd = s[gi + 1] === '.' ? gi + 2 : gi + 1;
      const word = c === 'gen' ? 'года' : c === 'prep' ? 'году' : c === 'dat' ? 'году' : 'год';
      put(start, end, ordinal(n, c));
      edits.push({ start: gi, end: gEnd, text: word });
      continue;
    }
    // dates: 6 июня 1944 года, — 11 ноября
    if (MONTHS.test(nextClean) && n >= 1 && n <= 31) {
      const yearFollows = /^\s*[\p{L}]+\s+\d{4}/u.test(s.slice(tailAt));
      const c: Case = INS_PREP.has(prev) ? 'ins' : DAT_PREP.has(prev) ? 'dat' : prev === 'по' ? 'acc' : GEN_PREP.has(prev) || GEN_WORDS.has(prev) || yearFollows ? 'gen' : 'nom';
      put(start, end, ordinal(n, c, 'n'));
      continue;
    }
    // a year right after a month: "6 июня 1944" (without "года")
    if (MONTHS.test(prevRaw.toLowerCase()) && n >= 1000 && n <= 2100) {
      put(start, end, ordinal(n, 'gen'));
      continue;
    }
    // century in digits: 19 век
    const cent = CENTURY[nextClean];
    if (cent) {
      both((v) => ordinal(v, cent[0]));
      continue;
    }
    // a list of years: "1928, 1932 и 1936 годов"
    if (n >= 1000 && n <= 2100 && !rng && /^\s*(,|и\s)/.test(s.slice(end)) && !GEN_PREP.has(prev) && !DAT_PREP.has(prev) && prev !== 'по') {
      const ahead = nounAhead(s, tailAt, YEAR);
      if (ahead) {
        put(start, end, ordinal(n, ahead[0]));
        continue;
      }
    }
    // "1867 — Онтарио, Квебек…": a year heading a line
    if (n >= 1000 && n <= 2100 && !before.trim() && /^\s*[—–]/.test(s.slice(end))) {
      put(start, end, ordinal(n) + ' год');
      continue;
    }
    // a year with a preposition and the noun further on: "с 1867 по 1873 год"
    if (n >= 1000 && n <= 2100 && !rng && nounAhead(s, tailAt, YEAR) && (GEN_PREP.has(prev) || DAT_PREP.has(prev) || prev === 'по' || LOC_PREP.has(prev))) {
      const c = prev === 'по' ? 'acc' : yearCase(prev);
      put(start, end, ordinal(n, c));
      continue;
    }
    // a lone year in brackets: (1805), (1899–1902)
    if (n >= 1000 && n <= 2100 && /\(\s*$/.test(before) && /^[\s–\-\d]*\)/.test(s.slice(end))) {
      if (rng) {
        both((v) => ordinal(v));
        const close = s.indexOf(')', end);
        edits.push({ start: close, end: close, text: ' годы' });
      } else put(start, end, ordinal(n) + ' год');
      continue;
    }
    // list items: 1) … 2) …
    if (s[end] === ')' && n < 20 && (prev === '' || prev === 'и' || /[:;,]\s*$/.test(before))) {
      put(start, end + 1, ordinal(n, 'nom', 'n') + ',');
      continue;
    }
    if (prev === 'этап' || prev === 'шаг') {
      put(start, end, ordinal(n));
      continue;
    }
    // percent, kilometres
    if (rawNext.startsWith('%')) {
      const c = caseBefore(prev, '');
      const pi = s.indexOf('%', end);
      edits.push({ start, end: pi + 1, text: `${cardinal(n, c)} ${percentWord(n, c)}` });
      continue;
    }
    if (next === 'км') {
      const c = caseBefore(prev, '');
      const ki = s.indexOf('км', end);
      edits.push({ start, end: ki + 2, text: `${cardinal(n, c)} ${kmWord(n, c)}` });
      continue;
    }
    // plain quantity
    const c: Case = prev === 'и' && lastCase ? lastCase : caseBefore(prev, nounNext);
    lastCase = c;
    const g: Gender = FEM_NOUN.test(next) ? 'f' : 'm';
    both((v) => cardinal(v, c, g));
  }
  return edits.sort((a, b) => a.start - b.start).filter((e, k, arr) => k === 0 || e.start >= arr[k - 1].end);
}

// Understands what the user asked the Scripture Assistant, typed or spoken:
//   • references:  "John 3:16", "1 John 4 8", "first corinthians thirteen four to seven",
//                  "psalm twenty three", "go to romans chapter 8 verse 28"
//   • navigation:  "next", "previous", "next chapter", "verse 5", "chapter 3"
//   • playback:    "read it again", "stop"
// Anything else is a free-text search.

// [abbrev used by en_kjv.json, display name, extra spoken/written aliases]
export const BOOKS = [
  ["gn", "Genesis", ["gen"]], ["ex", "Exodus", ["exod"]], ["lv", "Leviticus", ["lev"]],
  ["nm", "Numbers", ["num"]], ["dt", "Deuteronomy", ["deut"]], ["js", "Joshua", ["josh"]],
  ["jud", "Judges", ["judg"]], ["rt", "Ruth", []], ["1sm", "1 Samuel", ["1 sam"]],
  ["2sm", "2 Samuel", ["2 sam"]], ["1kgs", "1 Kings", ["1 kgs", "1 king"]], ["2kgs", "2 Kings", ["2 kgs", "2 king"]],
  ["1ch", "1 Chronicles", ["1 chron", "1 chronicle"]], ["2ch", "2 Chronicles", ["2 chron", "2 chronicle"]],
  ["ezr", "Ezra", []], ["ne", "Nehemiah", ["neh"]], ["et", "Esther", ["esth"]], ["job", "Job", []],
  ["ps", "Psalms", ["psalm", "psa", "ps", "salm", "salms"]], ["prv", "Proverbs", ["proverb", "prov"]],
  ["ec", "Ecclesiastes", ["eccl", "eccles"]], ["so", "Song of Solomon", ["song of songs", "songs of solomon", "song"]],
  ["is", "Isaiah", ["isa"]], ["jr", "Jeremiah", ["jer"]], ["lm", "Lamentations", ["lam"]],
  ["ez", "Ezekiel", ["ezek"]], ["dn", "Daniel", ["dan"]], ["ho", "Hosea", ["hos"]], ["jl", "Joel", []],
  ["am", "Amos", []], ["ob", "Obadiah", ["obad"]], ["jn", "Jonah", []], ["mi", "Micah", ["mic"]],
  ["na", "Nahum", ["nah"]], ["hk", "Habakkuk", ["hab"]], ["zp", "Zephaniah", ["zeph"]],
  ["hg", "Haggai", ["hag"]], ["zc", "Zechariah", ["zech"]], ["ml", "Malachi", ["mal"]],
  ["mt", "Matthew", ["matt", "mathew"]], ["mk", "Mark", []], ["lk", "Luke", []], ["jo", "John", []],
  ["act", "Acts", ["acts of the apostles"]], ["rm", "Romans", ["rom", "roman"]],
  ["1co", "1 Corinthians", ["1 cor", "1 corinthian"]], ["2co", "2 Corinthians", ["2 cor", "2 corinthian"]],
  ["gl", "Galatians", ["gal"]], ["eph", "Ephesians", ["ephes"]], ["ph", "Philippians", ["phil", "philippian", "phillipians"]],
  ["cl", "Colossians", ["col"]], ["1ts", "1 Thessalonians", ["1 thess", "1 thes"]],
  ["2ts", "2 Thessalonians", ["2 thess", "2 thes"]], ["1tm", "1 Timothy", ["1 tim"]], ["2tm", "2 Timothy", ["2 tim"]],
  ["tt", "Titus", []], ["phm", "Philemon", ["philem"]], ["hb", "Hebrews", ["heb", "hebrew"]],
  ["jm", "James", ["jas"]], ["1pe", "1 Peter", ["1 pet"]], ["2pe", "2 Peter", ["2 pet"]],
  ["1jo", "1 John", []], ["2jo", "2 John", []], ["3jo", "3 John", []], ["jd", "Jude", []],
  ["re", "Revelation", ["revelations", "rev"]],
];

export const BOOK_NAME = Object.fromEntries(BOOKS.map(([a, n]) => [a, n]));

/** Name as used in a reference: "Psalm 23:1", not "Psalms 23:1". */
export const refBookName = (abbrev, fallback) => (abbrev === "ps" ? "Psalm" : BOOK_NAME[abbrev] || fallback || abbrev);

// alias (as a token array) → abbrev, longest first so "song of solomon" beats "song"
const ALIASES = BOOKS.flatMap(([abbrev, name, extra]) =>
  [name, ...extra].map((alias) => ({ abbrev, words: alias.toLowerCase().split(" ") }))
).sort((a, b) => b.words.length - a.words.length);

// ---------- numbers ----------
const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ORDINALS = { first: "1", "1st": "1", second: "2", "2nd": "2", third: "3", "3rd": "3", i: "1", ii: "2", iii: "3" };

/** Turn spoken numbers into digit tokens: "twenty three" → "23", "three sixteen" → "3 16". */
function numberize(words) {
  const out = [];
  let cur = null; // number being built
  const flush = () => {
    if (cur !== null) out.push(String(cur));
    cur = null;
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w in UNITS) {
      // "twenty three" / "one hundred five" combine; "three sixteen" does not
      if (cur !== null && cur % 10 === 0 && cur % 100 !== 0 && cur >= 20) cur += UNITS[w];
      else if (cur !== null && cur % 100 === 0 && cur >= 100) cur += UNITS[w];
      else { flush(); cur = UNITS[w]; }
    } else if (w in TEENS) {
      if (cur !== null && cur % 100 === 0 && cur >= 100) cur += TEENS[w];
      else { flush(); cur = TEENS[w]; }
    } else if (w in TENS) {
      if (cur !== null && cur % 100 === 0 && cur >= 100) cur += TENS[w];
      else { flush(); cur = TENS[w]; }
    } else if (w === "hundred") {
      cur = (cur || 1) * 100;
    } else if (w === "and" && cur !== null && cur >= 100 && cur % 100 === 0 && /^[a-z]+$/.test(words[i + 1] || "") &&
      (words[i + 1] in UNITS || words[i + 1] in TEENS || words[i + 1] in TENS)) {
      // "one hundred and nineteen"
    } else {
      flush();
      out.push(w);
    }
  }
  flush();
  return out;
}

const normalizeCommand = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[‘’']/g, "")
    .replace(/(\d)\s*[:.]\s*(\d)/g, "$1 $2") // 3:16 → 3 16
    .replace(/(\d)\s*[-–—]\s*(\d)/g, "$1 to $2") // 4-7 → 4 to 7
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const LEAD_FILLERS = /^(please |can you |could you |would you |hey |ok |okay |now |then )*(go to |take me to |turn to |open |read |show me |show |find |play |look up |give me |bring up |read me |read from |open to )?(the book of |book of )?/;
const TRAIL_FILLERS = / (please|thanks|thank you|for me)$/;

const isNum = (w) => /^\d+$/.test(w || "");
const CHAPTER_WORDS = new Set(["chapter", "chapters", "chap", "ch", "chpt"]);
const VERSE_WORDS = new Set(["verse", "verses", "vs", "vss", "v", "vv", "ver", "vers", "vrs"]);
const INTRO_WORDS = new Set(["from", "at", "starting"]); // "luke 8 from 4 to 6"
const RANGE_WORDS = new Set(["to", "through", "thru", "until", "till", "and", "upto"]);

// ---------- book name matching (exact, then tolerant of typos / mishearing) ----------
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    prev = cur;
  }
  return prev[b.length];
}

const wordCost = (said, expected, fuzzy) => {
  if (said === expected) return 0;
  if (!fuzzy || !said || isNum(expected) || expected.length < 4 || said[0] !== expected[0]) return Infinity;
  const tol = expected.length >= 6 ? 2 : 1; // "mathe" → "matthew", "jeremia" → "jeremiah"
  const d = editDistance(said, expected, tol);
  return d <= tol ? d : Infinity;
};

/** Book name starting at words[i] → { abbrev, length } or null. */
function matchBookAt(words, i, fuzzy) {
  let best = null;
  for (const { abbrev, words: aw } of ALIASES) {
    let cost = 0;
    for (let k = 0; k < aw.length && cost !== Infinity; k++) cost += wordCost(words[i + k], aw[k], fuzzy);
    if (cost === Infinity) continue;
    if (!best || cost < best.cost || (cost === best.cost && aw.length > best.length)) best = { abbrev, length: aw.length, cost };
    if (cost === 0 && !fuzzy) return best; // aliases are longest-first
  }
  return best;
}

/**
 * Read "[chapter] 8 [verse|vs|from] 4 [to|through|-] [verse] 6" starting at words[j].
 * With `chapter` given, only the verse part is read.
 */
function readNumbers(words, j, chapter = null) {
  const skip = (set) => {
    while (set.has(words[j])) j++;
  };
  if (chapter === null) {
    skip(CHAPTER_WORDS);
    if (!isNum(words[j])) return null;
    chapter = +words[j++];
    if (words[j] === "of" && !isNum(words[j + 1])) return { chapter, end: j }; // "chapter 8 of luke"
  }
  let verse, endVerse;
  const save = j;
  skip(new Set([...INTRO_WORDS, ...VERSE_WORDS]));
  skip(VERSE_WORDS);
  if (isNum(words[j])) {
    verse = +words[j++];
    let k = j;
    if (words[k] === "up" && words[k + 1] === "to") k++;
    if (RANGE_WORDS.has(words[k])) {
      k++;
      while (VERSE_WORDS.has(words[k]) || CHAPTER_WORDS.has(words[k])) k++;
      if (isNum(words[k])) {
        if (isNum(words[k + 1]) && +words[k] === chapter) {
          endVerse = +words[k + 1]; // "luke 8:4 to 8:6"
          k += 2;
        } else {
          endVerse = +words[k];
          k += 1;
        }
        j = k;
      }
    }
  } else {
    j = save; // nothing verse-like after the chapter
  }
  if (endVerse !== undefined && endVerse < verse) endVerse = undefined;
  return { chapter, verse, endVerse, end: j };
}

// ---------- main ----------
export function parseCommand(input) {
  let text = normalizeCommand(input)
    .replace(/\b(vs|vv|v|ver|ch|chapter|verse|verses)(\d)/g, "$1 $2") // "vs8" → "vs 8"
    .replace(/\bup to\b/g, "upto")
    .replace(LEAD_FILLERS, "")
    .replace(TRAIL_FILLERS, "")
    .trim();
  if (!text) return { type: "none" };

  // Ordinal books: "first john" → "1 john"
  text = text.replace(/\b(first|second|third|1st|2nd|3rd|iii|ii|i)\s+(?=(samuel|kings?|chronicles?|corinthians?|thessalonians|timothy|peter|john)\b)/g,
    (m, o) => ORDINALS[o] + " ");
  const words = numberize(text.split(" "));
  const joined = words.join(" ");

  // Playback / navigation commands (whole utterance)
  if (/^(stop|pause|stop reading|be quiet|quiet|silence|stop talking)$/.test(joined)) return { type: "stop" };
  if (/^(repeat|again|(it|that) again|read (it|that) again|say (it|that) again|repeat (it|that)|one more time)$/.test(joined)) return { type: "repeat" };
  if (/^(next|next verse|continue|go on|keep going|read next|the next verse|and then)$/.test(joined)) return { type: "step", delta: 1 };
  if (/^(previous|prev|back|go back|previous verse|last verse|verse before|the previous verse)$/.test(joined)) return { type: "step", delta: -1 };
  if (/^(next chapter|the next chapter)$/.test(joined)) return { type: "chapterStep", delta: 1 };
  if (/^(previous chapter|last chapter|the previous chapter|chapter before)$/.test(joined)) return { type: "chapterStep", delta: -1 };

  // Within the current book/chapter: "verse 5", "vs 4 to 6", "from 4 to 6", "chapter 3 verse 4"
  if (VERSE_WORDS.has(words[0]) || (INTRO_WORDS.has(words[0]) && !matchBookAt(words, 1, true))) {
    const r = readNumbers(words, 0, 0);
    if (r?.verse && r.end === words.length) return { type: "relative", verse: r.verse, endVerse: r.endVerse };
  }
  if (CHAPTER_WORDS.has(words[0])) {
    const r = readNumbers(words, 0);
    if (r && r.end === words.length) return { type: "relative", chapter: r.chapter, verse: r.verse, endVerse: r.endVerse };
    // "chapter 8 of luke [verse 4 to 6]"
    if (r && words[r.end] === "of") {
      const book = matchBookAt(words, r.end + 1, false) || matchBookAt(words, r.end + 1, true);
      if (book) {
        const tail = readNumbers(words, r.end + 1 + book.length, r.chapter);
        if (tail.end === words.length) return { type: "reference", book: book.abbrev, chapter: r.chapter, verse: tail.verse, endVerse: tail.endVerse };
      }
    }
  }

  // Book references: exact names first, then forgiving spellings
  const ref = findReference(words, false) || findReference(words, true);
  if (ref) return { type: "reference", ...ref };

  return { type: "search", query: input };
}

function findReference(words, fuzzy) {
  for (let i = 0; i < words.length; i++) {
    const book = matchBookAt(words, i, fuzzy);
    if (!book) continue;
    const r = readNumbers(words, i + book.length);
    if (!r) continue; // a book name alone is not a reference ("mark my words")
    // The reference should be the request, not a number that happens to follow a
    // book-like word inside a long quote.
    const leftover = words.length - (r.end - i);
    if (leftover > 3) continue;
    return { book: book.abbrev, chapter: r.chapter, verse: r.verse, endVerse: r.endVerse };
  }
  return null;
}

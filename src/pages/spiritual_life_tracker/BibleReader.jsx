// BibleReader.jsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { usePageActive } from "../../context/PageActivity";
import { useParams } from "react-router-dom";
import bible from "../../data/en_kjv.json";
import { flattenBible } from "../../utils/flattenBible";

import axiosBase from "../../utils/axiosBase";
import Verse from "../../component/shared/Verse"
import Fuse from "fuse.js";
import { useSwipeable } from "react-swipeable"; //
import ChapterTTS from "../../component/shared/ChapterTTS";
import BibleControls from "../../component/shared/BibleControls";
import BibleNavigator, { sectionOf } from "../../component/shared/BibleNavigator";
import "../../styles/biblecontrols.css";
import "../../styles/bible.css";
import "../../styles/bible-controls.css";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useScripture } from "../../context/ScriptureContext";
import { MOODS, useMoodStore } from "../../store/MoodStore";
import {
  Sun, Moon, Search, BookOpen, ChevronDown, ChevronLeft, ChevronRight, X, Type, Bookmark,
} from "lucide-react";

const OLD_TESTAMENT_BOOKS = 39;
const TEXT_SCALES = [0.9, 1, 1.1, 1.2, 1.35, 1.5];
const safeGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

// Map of short names or abbreviations to full book names
const BOOK_FULL_NAMES = {
  gn: "Genesis",
  ex: "Exodus",
  lv: "Leviticus",
  nm: "Numbers",
  dt: "Deuteronomy",
  js: "Joshua",
  jud: "Judges",
  rt: "Ruth",
  "1sm": "1 Samuel",
  "2sm": "2 Samuel",
  "1kgs": "1 Kings",
  "2kgs": "2 Kings",
  "1ch": "1 Chronicles",
  "2ch": "2 Chronicles",
  ezr: "Ezra",
  ne: "Nehemiah",
  et: "Esther",
  job: "Job",
  ps: "Psalms",
  prv: "Proverbs",
  ec: "Ecclesiastes",
  so: "Song of Solomon",
  is: "Isaiah",
  jr: "Jeremiah",
  lm: "Lamentations",
  ez: "Ezekiel",
  dn: "Daniel",
  ho: "Hosea",
  jl: "Joel",
  am: "Amos",
  ob: "Obadiah",
  jn: "Jonah",
  mi: "Micah",
  na: "Nahum",
  hk: "Habakkuk",
  zp: "Zephaniah",
  hg: "Haggai",
  zc: "Zechariah",
  ml: "Malachi",
  mt: "Matthew",
  mk: "Mark",
  lk: "Luke",
  jo: "John",
  act: "Acts",
  rm: "Romans",
  "1co": "1 Corinthians",
  "2co": "2 Corinthians",
  gl: "Galatians",
  eph: "Ephesians",
  ph: "Philippians",
  cl: "Colossians",
  "1ts": "1 Thessalonians",
  "2ts": "2 Thessalonians",
  "1tm": "1 Timothy",
  "2tm": "2 Timothy",
  tt: "Titus",
  phm: "Philemon",
  hb: "Hebrews",
  jm: "James",
  "1pe": "1 Peter",
  "2pe": "2 Peter",
  "1jo": "1 John",
  "2jo": "2 John",
  "3jo": "3 John",
  jd: "Jude",
  re: "Revelation",
};


export default function BibleReader() {
  const [allVerses, setAllVerses] = useState([]);
  const [bookNames, setBookNames] = useState([]);
  const [selectedBookName, setSelectedBookName] = useState("");
  const [selectedChapterNumber, setSelectedChapterNumber] = useState(1);
  const [displayedVerses, setDisplayedVerses] = useState([]);
  const [isLoadingVerses, setIsLoadingVerses] = useState(false);
  const [verseSeen, setVerseSeen] = useState([]);
  const [ttsSpeed, setTtsSpeed] = useState(0.7);
  const { sidebarOpen } = useAuth();
  const pageActive = usePageActive();
  const { claimBibleTool, updateBibleTool } = useScripture();
  const { selectedMood, isPlaying: isMoodPlaying, autoPlayOnTTS, playMood } = useMoodStore();
  const [controlsVisible, setControlsVisible] = useState(false);
  const hideTimerRef = useRef(null);

  const startMoodForTTS = useCallback(() => {
    if (!autoPlayOnTTS || isMoodPlaying) return;
    const mood = MOODS.find((item) => item.name === selectedMood)
      || MOODS.find((item) => item.id === "grateful");
    if (mood) playMood(mood.id);
  }, [autoPlayOnTTS, isMoodPlaying, playMood, selectedMood]);

  const touchStartX = useRef(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [progress, setProgress] = useState(0);
  const fuseRef = useRef(null);
  const [searchVisible, setSearchVisible] = useState(false);
  const searchRef = useRef(null);
  const [selectorsVisible, setSelectorsVisible] = useState(false);
  const selectorsRef = useRef(null);
  const [pendingHighlight, setPendingHighlight] = useState(null);
  const selectedBookNameRef = useRef("");
  useEffect(() => { selectedBookNameRef.current = selectedBookName; }, [selectedBookName]);
  const touchStartY = useRef(0);
  const controlsRef = useRef(null);
  const ttsRef = useRef(null);
  const verseOffsetsRef = useRef([]);


  // ── Theme: always follows the app's light/dark mode ──
  // ThemeContext writes data-theme="Dark" | "Default" | … on <html>.
  const { setCurrentTheme } = useTheme() || {};
  const readAppTheme = () =>
    document.documentElement.getAttribute("data-theme") === "Dark" ? "dark" : "light";
  const [theme, setTheme] = useState(readAppTheme);

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(readAppTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  // The reader's switch changes the app-wide theme, so both stay in sync.
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setCurrentTheme?.(next);
  };

  // ── Reading comfort: text size ──
  const [textScale, setTextScale] = useState(() => {
    const saved = parseFloat(safeGet("bibleTextScale"));
    return TEXT_SCALES.includes(saved) ? saved : 1.1;
  });
  const changeTextScale = (dir) => {
    setTextScale((cur) => {
      const i = TEXT_SCALES.indexOf(cur);
      const next = TEXT_SCALES[Math.min(TEXT_SCALES.length - 1, Math.max(0, i + dir))];
      safeSet("bibleTextScale", String(next));
      return next;
    });
  };

  const [homeVerses, setHomeVerses] = useState([]);
  const [ttsState, setTtsState] = useState({ speaking: false, loading: false, index: -1 });
  const [currentVerse, setCurrentVerse] = useState(1);
  const [lastRead, setLastRead] = useState(() => {
    try { return JSON.parse(safeGet("bibleLastRead") || "null"); } catch { return null; }
  });

  const { book, chapter, verse } = useParams();

  const cancelChapterSpeech = useCallback(() => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    return () => cancelChapterSpeech();
  }, [cancelChapterSpeech]);

  const stopReaderSession = useCallback(() => {
    ttsRef.current?.stop?.();
    cancelChapterSpeech();
    setTtsState({ speaking: false, loading: false, index: -1 });
  }, [cancelChapterSpeech]);

  useEffect(() => {
    if (!pageActive) return;
    claimBibleTool(
      "reader",
      { route: "/bible", reference: "Bible Reader", verseText: "Choose a passage" },
      { stop: stopReaderSession }
    );
  }, [pageActive, claimBibleTool, stopReaderSession]);



  const normalizeBookName = (input) => {
    if (!input) return null;

    const key = input.toLowerCase().replace(/\s+/g, "");
    return BOOK_FULL_NAMES[key] || input;
  };



  useEffect(() => {
    const fetchVerseSeenData = async () => {
      try {

        const response = await axiosBase.get("/api/user/getUserVerseSeen")
        const verseSeenData = response?.data?.verseSeen;
        console.log("Fetched verse seen data:", response);
        setVerseSeen(verseSeenData);
      }
      catch (err) {
        console.error("Error fetching verse seen data:", err);
      }
    }
    fetchVerseSeenData();
  }, []);

  // Initialize flattened Bible and first 3 random verses
  useEffect(() => {
    const { verses } = flattenBible(bible);

    const versesWithFullNames = verses.map((v) => ({
      ...v,
      book: BOOK_FULL_NAMES[v.book] || v.book,
    }));

    setAllVerses(versesWithFullNames);

    const uniqueBooks = [...new Set(versesWithFullNames.map((v) => v.book))];
    setBookNames(uniqueBooks);

    const displayThreeVerses = () => {
      if (verseSeen?.length) {
        // Sort history by totalTimeSeen
        const sorted = [...verseSeen].sort(
          (a, b) => b.totalTimeSeen - a.totalTimeSeen
        );

        // Map top seen verses to full verse objects
        const topVerses = [];
        const seenBookChapters = new Set();

        // ---------- PASS 1: enforce different book+chapter ----------
        for (let v of sorted) {
          const key = `${v.book}:${v.chapter}`;

          if (seenBookChapters.has(key)) continue;

          const fullVerse = allVerses.find(
            vv =>
              vv.book === v.book &&
              vv.chapter === v.chapter &&
              vv.verse === v.verse
          );

          if (fullVerse) {
            topVerses.push(fullVerse);
            seenBookChapters.add(key);
          }

          if (topVerses.length === 3) break;
        }

        // ---------- PASS 2: relax rule if needed ----------
        if (topVerses.length < 3) {
          for (let v of sorted) {
            const alreadyPicked = topVerses.some(
              tv =>
                tv.book === v.book &&
                tv.chapter === v.chapter &&
                tv.verse === v.verse
            );

            if (alreadyPicked) continue;

            const fullVerse = allVerses.find(
              vv =>
                vv.book === v.book &&
                vv.chapter === v.chapter &&
                vv.verse === v.verse
            );

            if (fullVerse) {
              topVerses.push(fullVerse);
            }

            if (topVerses.length === 3) break;
          }
        }


        return [
          ...topVerses,
          ...getRandomVerses(3 - topVerses.length, versesWithFullNames, topVerses),
        ];
      } else {
        return getRandomVerses(3, versesWithFullNames);
      }
    };

    const picks = displayThreeVerses();
    setHomeVerses(picks);
    // Don't replace a chapter the reader has already opened
    setDisplayedVerses((cur) => (cur.length && cur[0]?.book && selectedBookNameRef.current ? cur : picks));
  }, [verseSeen]);

  // combining verses to create a chapter text
  const buildChapterText = () => {
    if (!displayedVerses.length) return "";

    let offset = 0;
    verseOffsetsRef.current = displayedVerses.map((v, i) => {
      const start = offset;
      offset += v.text.length + 1; // + space
      return {
        index: i,
        start,
        book: v.book,
        chapter: v.chapter,
        verse: v.verse
      };
    });

    return displayedVerses.map(v => v.text).join(" ");
  };




  // Initialize Fuse.js for fuzzy search
  useEffect(() => {
    if (allVerses.length) {
      fuseRef.current = new Fuse(allVerses, {
        keys: ["text", "book"],
        includeScore: true,
        threshold: 0.4,
        ignoreLocation: true,
        minMatchCharLength: 3,
      });
    }
  }, [allVerses]);

  // Trigger search on button click
  const handleSearchClick = () => {
    if (!searchQuery.trim() || !fuseRef.current) return;

    setIsSearching(true);
    setHasSearched(true);
    setSearchResults([]);
    setSearchVisible(false)


    // Small delay to allow loading bar to show (UX polish)
    setTimeout(() => {
      const results = fuseRef.current.search(searchQuery.trim());
      const query = searchQuery.trim().toLowerCase();

      const ranked = results
        .map((r) => {
          const text = r.item.text.toLowerCase();
          const book = r.item.book.toLowerCase();

          let boost = 0;

          // Exact phrase match → strongest signal
          if (text.includes(query)) boost -= 0.15;

          // Book name relevance
          if (book.includes(query)) boost -= 0.1;

          // Slight preference for shorter verses
          boost += Math.min(text.length / 1000, 0.1);

          return {
            ...r.item,
            _score: r.score + boost,
          };
        })
        .sort((a, b) => a._score - b._score);

      setSearchResults(ranked.slice(0, 20));
      setIsSearching(false);
    }, 300);
  };

  useEffect(() => {
    if (!allVerses.length) return;
    if (!book || !chapter) return;

    const normalizedBook = normalizeBookName(book);

    setSelectedBookName(normalizedBook);
    setSelectedChapterNumber(Number(chapter));

    const chapterVerses = allVerses.filter(
      (v) => v.book === normalizedBook && v.chapter === Number(chapter)
    );

    setDisplayedVerses(chapterVerses);

    if (verse) {
      setPendingHighlight({
        book: normalizedBook,
        chapter: Number(chapter),
        verse: Number(verse)
      });
    }
  }, [allVerses, book, chapter, verse]);

  useEffect(() => {
    console.log("isSearching is:", isSearching);
  }, [isSearching])

  // Helper to pick random verses excluding an optional "exclude" array
  const getRandomVerses = (count, versesArray, exclude = []) => {
    const result = [];
    const available = versesArray.filter((v) =>
      !exclude.some((ex) => ex.book === v.book && ex.chapter === v.chapter && ex.verse === v.verse)
    );

    for (let i = 0; i < count; i++) {
      if (!available.length) break;
      const randomIndex = Math.floor(Math.random() * available.length);
      result.push(available[randomIndex]);
      available.splice(randomIndex, 1); // remove picked verse
    }

    return result;
  };


  const handleBookSelection = (bookName) => {
    exitSearchMode();
    setSelectedBookName(bookName);
    setSelectedChapterNumber(1);
    displayChapterVerses(bookName, 1);
  };
  // 🔴 Exit search mode and return to reading mode
  const exitSearchMode = () => {
    setSearchResults([]);
    setHasSearched(false);
    setSearchQuery("");
  };

  const handleChapterSelection = (chapterNumber) => {
    exitSearchMode();
    setSelectedChapterNumber(chapterNumber);
    displayChapterVerses(selectedBookName, chapterNumber);
  };

  const displayChapterVerses = (bookName, chapterNumber) => {
    setIsLoadingVerses(true);
    const entry = { book: bookName, chapter: chapterNumber };
    setLastRead(entry);
    safeSet("bibleLastRead", JSON.stringify(entry));
    setTimeout(() => document.querySelector(".br-chapter-head")?.scrollIntoView({ block: "start" }), 60);

    const chapterVerses = allVerses.filter(
      (v) => v.book === bookName && v.chapter === chapterNumber
    );

    setDisplayedVerses(chapterVerses);

    setTimeout(() => setIsLoadingVerses(false), 300);
  };



  const maximumChapterNumber = selectedBookName
    ? Math.max(
      ...allVerses
        .filter((v) => v.book === selectedBookName)
        .map((v) => v.chapter)
    )
    : 1;



  const moveChapter = (direction) => {
    if (!selectedBookName) {
      console.debug("moveChapter: no selectedBookName (we're on random view) - ignoring");
      return;
    }

    const bookIndex = bookNames.indexOf(selectedBookName);
    if (bookIndex === -1) {
      console.warn("moveChapter: selectedBookName not found in bookNames", selectedBookName);
      return;
    }

    let newBook = selectedBookName;
    let newChapter = selectedChapterNumber;

    if (direction === "next") {
      if (selectedChapterNumber < maximumChapterNumber) {
        newChapter = selectedChapterNumber + 1;
      } else if (bookIndex < bookNames.length - 1) {
        newBook = bookNames[bookIndex + 1];
        newChapter = 1;
      } else {
        console.debug("moveChapter: already at last book and last chapter");
        return;
      }
    } else if (direction === "prev") {
      if (selectedChapterNumber > 1) {
        newChapter = selectedChapterNumber - 1;
      } else if (bookIndex > 0) {
        newBook = bookNames[bookIndex - 1];
        newChapter = Math.max(...allVerses.filter(v => v.book === newBook).map(v => v.chapter));
        if (!newChapter || newChapter < 1) newChapter = 1;
      } else {
        console.debug("moveChapter: already at first book and first chapter");
        return;
      }
    } else {
      console.warn("moveChapter: unknown direction", direction);
      return;
    }

    console.debug("moveChapter ->", { from: `${selectedBookName} ${selectedChapterNumber}`, to: `${newBook} ${newChapter}` });

    // IMPORTANT: update selection state so UI reflects change
    exitSearchMode();
    setSelectedBookName(newBook);
    setSelectedChapterNumber(newChapter);
    // update displayed verses
    displayChapterVerses(newBook, newChapter);
  };


  let speechBlocked = false;

  const navigateChapter = (direction) => {
    speechBlocked = true;
    window.speechSynthesis.cancel();
    moveChapter(direction);

    setTimeout(() => {
      speechBlocked = false;
    }, 300);
  };

  useEffect(() => {
    const handleKey = (e) => {
      if (!selectedBookName) return;
      // Arrow keys belong to text fields and sliders while they're focused
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;

      if (e.key === "ArrowRight") {
        navigateChapter("next");
      }

      if (e.key === "ArrowLeft") {
        window.speechSynthesis.cancel();
        navigateChapter("prev");
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selectedBookName, selectedChapterNumber, allVerses, bookNames]); // include bookNames & allVerses


  const handleVerseSeen = async (verse, timeSpent) => {
    try {
      await axiosBase.post("/api/user/verse-seen", {
        book: verse.book,
        chapter: verse.chapter,
        verse: verse.verse,
        timeSpent
      });
    } catch (err) {
      console.error("Error saving verse seen:", err);
    }
  };
  const isReadingChapter = !!selectedBookName;


  useEffect(() => {
    const handler = (e) => {
      const { book, chapter, verse } = e.detail;

      // 🔴 EXIT SEARCH MODE
      setSearchResults([]);
      setHasSearched(false);
      setSearchQuery("");

      // ✅ Update selectors
      setSelectedBookName(book);
      setSelectedChapterNumber(chapter);

      // ✅ Load chapter verses
      const chapterVerses = allVerses.filter(
        (v) => v.book === book && v.chapter === chapter
      );

      setDisplayedVerses(chapterVerses);
      setPendingHighlight({ book, chapter, verse });
    };

    window.addEventListener("go-to-verse", handler);
    return () => window.removeEventListener("go-to-verse", handler);
  }, [allVerses]);

  useEffect(() => {
    if (!pendingHighlight || !displayedVerses.length) return;

    const { book, chapter, verse } = pendingHighlight;
    const safeBookId = book.replace(/\s+/g, "-").toLowerCase();

    // Wait until the verse exists in the DOM
    const interval = setInterval(() => {
      const el = document.getElementById(`v-${safeBookId}-${chapter}-${verse}`);
      if (!el) return;

      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("verse-highlight");

      setTimeout(() => el.classList.remove("verse-highlight"), 3000);

      clearInterval(interval);
      setPendingHighlight(null);
    }, 50);

    return () => clearInterval(interval);
  }, [pendingHighlight, displayedVerses]);





  // Close search/selectors if clicked outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchVisible(false);
      }
      if (selectorsRef.current && !selectorsRef.current.contains(event.target)) {
        setSelectorsVisible(false);
      }
    };


    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Show controls on mouse activity
  const showControls = useCallback(() => {
    // Clear any existing hide timer
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }
    setControlsVisible(true);
  }, []);

  // Hide controls after delay
  const hideControls = useCallback(() => {
    hideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, 3500);
  }, []);

  // Handle mouse movement in verses container
  const handleVersesMouseMove = useCallback(() => {
    showControls();
  }, [showControls]);

  // Handle mouse leaving verses container
  const handleVersesMouseLeave = useCallback(() => {
    hideControls();
  }, [hideControls]);

  // Handle touch on verses container
  const handleVersesTouchStart = useCallback(() => {
    showControls();
    hideControls();
  }, [showControls, hideControls]);






  // Chapters per book, for the navigator
  const chapterCounts = useMemo(() => {
    const m = {};
    for (const v of allVerses) if (!m[v.book] || v.chapter > m[v.book]) m[v.book] = v.chapter;
    return m;
  }, [allVerses]);

  // Track which verse is at the top of the reading area (drives "Verse X of Y")
  useEffect(() => {
    if (!selectedBookName || hasSearched || isLoadingVerses) return;
    setCurrentVerse(1);
    const els = document.querySelectorAll(".br-text .br-verse");
    if (!els.length) return;
    const visible = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const n = Number(e.target.id.split("-").pop());
          if (e.isIntersecting) visible.set(n, true);
          else visible.delete(n);
        }
        if (visible.size) setCurrentVerse(Math.min(...visible.keys()));
      },
      { rootMargin: "-90px 0px -55% 0px", threshold: 0 }
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [selectedBookName, selectedChapterNumber, displayedVerses, hasSearched, isLoadingVerses]);

  const jumpToVerse = (n) => {
    const safeBookId = selectedBookName.replace(/\s+/g, "-").toLowerCase();
    const el = document.getElementById(`v-${safeBookId}-${selectedChapterNumber}-${n}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("verse-highlight");
    setTimeout(() => el.classList.remove("verse-highlight"), 1600);
    setCurrentVerse(n);
  };

  // ── navigation helpers for the new layout ──
  const openChapter = (bookName, chapterNumber) => {
    window.speechSynthesis?.cancel();
    exitSearchMode();
    setSelectorsVisible(false);
    setSelectedBookName(bookName);
    setSelectedChapterNumber(chapterNumber);
    displayChapterVerses(bookName, chapterNumber);
  };

  const goHome = () => {
    window.speechSynthesis?.cancel();
    exitSearchMode();
    setSelectorsVisible(false);
    setSelectedBookName("");
    setDisplayedVerses(homeVerses);
  };

  const bookIndex = bookNames.indexOf(selectedBookName);
  const testament = bookIndex === -1 ? "" : bookIndex < OLD_TESTAMENT_BOOKS ? "Old Testament" : "New Testament";
  const isFirstChapter = bookIndex === 0 && selectedChapterNumber === 1;
  const isLastChapter = bookIndex === bookNames.length - 1 && selectedChapterNumber === maximumChapterNumber;
  const prevLabel = selectedChapterNumber > 1
    ? `${selectedBookName} ${selectedChapterNumber - 1}`
    : bookIndex > 0 ? bookNames[bookIndex - 1] : "";
  const nextLabel = selectedChapterNumber < maximumChapterNumber
    ? `${selectedBookName} ${selectedChapterNumber + 1}`
    : bookIndex < bookNames.length - 1 ? `${bookNames[bookIndex + 1]} 1` : "";
  const showingSearch = hasSearched;
  const spokenVerseNumber = ttsState.speaking
    ? verseOffsetsRef.current[ttsState.index]?.verse
    : null;
  const contextVerse = showingSearch
    ? searchResults[0]
    : displayedVerses.find((item) => item.verse === (spokenVerseNumber || currentVerse)) || displayedVerses[0];
  const contextReference = contextVerse
    ? `${contextVerse.book} ${contextVerse.chapter}:${contextVerse.verse}`
    : selectedBookName
      ? `${selectedBookName} ${selectedChapterNumber}`
      : "Bible Reader";
  const contextRoute = contextVerse
    ? `/bible/${encodeURIComponent(contextVerse.book)}/${contextVerse.chapter}/${contextVerse.verse}`
    : selectedBookName
      ? `/bible/${encodeURIComponent(selectedBookName)}/${selectedChapterNumber}`
      : "/bible";

  useEffect(() => {
    updateBibleTool("reader", {
      route: contextRoute,
      reference: contextReference,
      verseText: contextVerse?.text || "",
      isSpeaking: ttsState.speaking,
    });
  }, [pageActive, updateBibleTool, contextRoute, contextReference, contextVerse?.text, ttsState.speaking]);

  const QUICK_STARTS = [
    ["Genesis", 1, "In the beginning"],
    ["Psalms", 23, "The Lord is my shepherd"],
    ["Matthew", 5, "The Sermon on the Mount"],
    ["John", 1, "The Word made flesh"],
  ];

  return (
    <div className="bible-page br" data-theme={theme} style={{ "--br-scale": textScale }}>
      {isSearching && (
        <div className="br-loading" aria-hidden="true"><span /></div>
      )}

      {/* ── Header ── */}
      <header className="br-header">
        <div className="br-header-inner">
          <button type="button" className="br-brand" onClick={goHome} title="Bible home">
            <span className="br-brand-mark"><BookOpen /></span>
            <span className="br-brand-text">
              <strong>Holy Bible</strong>
              <small>King James Version</small>
            </span>
          </button>

          {/* Book & chapter picker */}
          <div className="br-pop-wrap br-picker" ref={selectorsRef}>
            <button
              type="button"
              className="br-ref-btn"
              onClick={() => { setSelectorsVisible((v) => !v); setSearchVisible(false); }}
              aria-expanded={selectorsVisible}
            >
              <span className="br-ref-text">
                {selectedBookName ? `${selectedBookName} ${selectedChapterNumber}` : "Choose a book"}
              </span>
              <ChevronDown className={selectorsVisible ? "rotate-180" : ""} />
            </button>
            {selectorsVisible && (
              <div className="br-pop br-pop--center br-pop--nav">
                <BibleNavigator
                  bookNames={bookNames}
                  chapterCounts={chapterCounts}
                  currentBook={selectedBookName}
                  currentChapter={selectedChapterNumber}
                  onSelect={(b, c) => openChapter(b, c)}
                  onClose={() => setSelectorsVisible(false)}
                />
              </div>
            )}
          </div>

          <div className="br-tools">
            {/* Search */}
            <div className="br-pop-wrap" ref={searchRef}>
              <button
                type="button"
                className={`br-icon-btn ${searchVisible ? "is-active" : ""}`}
                onClick={() => { setSearchVisible((v) => !v); setSelectorsVisible(false); }}
                aria-label="Search the Bible"
                title="Search"
              >
                <Search />
              </button>
              {searchVisible && (
                <div className="br-pop br-pop--right br-search">
                  <div className="br-pop-label">Search the Bible</div>
                  <div className="br-search-row">
                    <input
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="A word, phrase or book"
                      className="br-input"
                      onKeyDown={(e) => e.key === "Enter" && handleSearchClick()}
                    />
                    <button type="button" className="br-btn br-btn--primary" onClick={handleSearchClick} disabled={isSearching}>
                      {isSearching ? "Searching…" : "Search"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Text size */}
            <div className="br-size" role="group" aria-label="Text size">
              <button
                type="button"
                className="br-icon-btn br-size-btn"
                onClick={() => changeTextScale(-1)}
                disabled={textScale === TEXT_SCALES[0]}
                aria-label="Smaller text"
                title="Smaller text"
              >
                <Type className="br-type-sm" />
              </button>
              <button
                type="button"
                className="br-icon-btn br-size-btn"
                onClick={() => changeTextScale(1)}
                disabled={textScale === TEXT_SCALES[TEXT_SCALES.length - 1]}
                aria-label="Larger text"
                title="Larger text"
              >
                <Type />
              </button>
            </div>

            {/* Theme */}
            <button
              type="button"
              className="br-icon-btn"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? <Sun /> : <Moon />}
            </button>
          </div>
        </div>
      </header>

      {/* ── Reading area ── */}
      <main
        className="verses-container br-main"
        onMouseEnter={handleVersesMouseMove}
        onMouseMove={handleVersesMouseMove}
        onMouseLeave={handleVersesMouseLeave}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0].clientX;
          touchStartY.current = e.touches[0].clientY;
          handleVersesTouchStart();
        }}
        onTouchEnd={(e) => {
          if (!selectedBookName || showingSearch) return;
          const touch = e.changedTouches[0];
          const diffX = touchStartX.current - touch.clientX;
          const diffY = touchStartY.current - touch.clientY;
          if (Math.abs(diffX) > 60 && Math.abs(diffX) > Math.abs(diffY) * 1.5) {
            navigateChapter(diffX > 0 ? "next" : "prev");
          }
        }}
      >
        {showingSearch ? (
          /* Search results */
          <section>
            <div className="br-section-head">
              <div>
                <div className="br-eyebrow">Search</div>
                <h1 className="br-section-title">
                  {isSearching
                    ? "Searching…"
                    : `${searchResults.length} result${searchResults.length === 1 ? "" : "s"} for “${searchQuery}”`}
                </h1>
              </div>
              <button type="button" className="br-btn br-btn--ghost" onClick={exitSearchMode}>
                <X /> Clear
              </button>
            </div>
            {!isSearching && searchResults.length === 0 ? (
              <div className="br-empty">
                No verses matched. Try fewer words or a different spelling, for example “shepherd” or “love one another”.
              </div>
            ) : (
              <div className="br-card-list">
                {searchResults.map((v, index) => (
                  <Verse
                    key={`${v.book}-${v.chapter}-${v.verse}-search-${index}`}
                    verse={v}
                    isChapterVerse={false}
                    handleVerseSeen={handleVerseSeen}
                  />
                ))}
              </div>
            )}
          </section>
        ) : isReadingChapter ? (
          /* Chapter */
          <article className="br-chapter">
            <div className="br-chapter-head">
              {testament && (
                <div className="br-eyebrow">
                  {testament}
                  <span className="br-eyebrow-sep">·</span>
                  {sectionOf(bookNames, selectedBookName)}
                </div>
              )}
              <h1 className="br-book-title">{selectedBookName}</h1>
              <div className="br-chapter-sub">Chapter {selectedChapterNumber}</div>
              <div className="br-listen">
                <ChapterTTS
                  ref={ttsRef}
                  text={buildChapterText()}
                  speed={ttsSpeed}
                  progress={progress}
                  setProgress={setProgress}
                  verseOffsetsRef={verseOffsetsRef}
                  onStateChange={setTtsState}
                  onPlaybackStart={startMoodForTTS}
                />
                <span className="br-listen-label">
                  {ttsState.speaking ? "Reading aloud…" : "Listen to this chapter"}
                </span>
              </div>
            </div>

            {isLoadingVerses ? (
              <div className="br-skeleton" aria-hidden="true">
                {[92, 100, 84, 96, 70, 100, 88].map((w, i) => (
                  <span key={i} style={{ width: `${w}%` }} />
                ))}
              </div>
            ) : (
              <div className="br-text">
                {displayedVerses.map((v) => (
                  <Verse
                    key={`${v.book}-${v.chapter}-${v.verse}`}
                    verse={v}
                    isChapterVerse
                    handleVerseSeen={handleVerseSeen}
                  />
                ))}
              </div>
            )}

            <nav className="br-chapter-nav" aria-label="Chapter navigation">
              <button
                type="button"
                className="br-nav-btn"
                onClick={() => navigateChapter("prev")}
                disabled={isFirstChapter}
              >
                <ChevronLeft />
                <span>
                  <small>Previous</small>
                  {prevLabel || "—"}
                </span>
              </button>
              <button
                type="button"
                className="br-nav-btn br-nav-btn--next"
                onClick={() => navigateChapter("next")}
                disabled={isLastChapter}
              >
                <span>
                  <small>Next</small>
                  {nextLabel || "—"}
                </span>
                <ChevronRight />
              </button>
            </nav>
          </article>
        ) : (
          /* Home */
          <section>
            <div className="br-section-head">
              <div>
                <div className="br-eyebrow">Today</div>
                <h1 className="br-section-title">
                  {verseSeen?.length ? "Verses you keep returning to" : "A few verses to begin with"}
                </h1>
              </div>
            </div>

            <div className="br-quick">
              {lastRead?.book && (
                <button
                  type="button"
                  className="br-quick-btn br-quick-btn--primary"
                  onClick={() => openChapter(lastRead.book, lastRead.chapter)}
                >
                  <Bookmark />
                  <span>
                    <small>Continue reading</small>
                    {lastRead.book} {lastRead.chapter}
                  </span>
                </button>
              )}
              {QUICK_STARTS.map(([b, c, hint]) => (
                <button key={b + c} type="button" className="br-quick-btn" onClick={() => openChapter(b, c)}>
                  <span>
                    <small>{hint}</small>
                    {b} {c}
                  </span>
                </button>
              ))}
            </div>

            {displayedVerses.length > 0 ? (
              <div className="br-card-list">
                {displayedVerses.map((v, index) => (
                  <Verse
                    key={`${v.book}-${v.chapter}-${v.verse}-${index}`}
                    verse={v}
                    isChapterVerse={false}
                    handleVerseSeen={handleVerseSeen}
                  />
                ))}
              </div>
            ) : (
              <div className="br-empty">Loading verses…</div>
            )}
          </section>
        )}
      </main>

      {isReadingChapter && !showingSearch && (
        <BibleControls
          bookName={selectedBookName}
          chapter={selectedChapterNumber}
          bookNames={bookNames}
          chapterCounts={chapterCounts}
          onSelectChapter={openChapter}
          onPrev={() => navigateChapter("prev")}
          onNext={() => navigateChapter("next")}
          prevLabel={isFirstChapter ? "" : prevLabel}
          nextLabel={isLastChapter ? "" : nextLabel}
          ttsRef={ttsRef}
          ttsState={ttsState}
          ttsSpeed={ttsSpeed}
          setTtsSpeed={setTtsSpeed}
          verseCount={displayedVerses.length}
          currentVerse={currentVerse}
          onJumpToVerse={jumpToVerse}
        />
      )}
    </div>
  );
}

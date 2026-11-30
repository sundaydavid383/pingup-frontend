import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import axios from "axios";
import {
  Eye,
  EyeOff,
  ChevronDown,
  Check,
  X,
  Loader2,
  AlertCircle,
  Upload,
  Mail,
} from "lucide-react";
import Loading from "./shared/Loading";
import ProfileAvatar from "./shared/ProfileAvatar";
import LocationDropdown from "./shared/LocationDropdown";
import { useAuth } from "../context/AuthContext";
import location from "../utils/location";
import "../styles/ui.css";
import "../styles/signupform.css";
import "../styles/signup-additions.css";

const API = import.meta.env.VITE_SERVER;

/* ═══════════════════════════════════════════════════════════════════
   Module constants — built once, not on every render.
   ═══════════════════════════════════════════════════════════════════ */

/** Each step says what it needs *and why*, so no field feels like a demand. */
const STEPS = [
  {
    key: "account",
    title: "Your account",
    blurb: "Your name and email are how people find you. The password keeps the account yours.",
  },
  {
    key: "handle",
    title: "Your handle",
    blurb: "Pick the @name people will see, and a photo if you'd like one.",
  },
  {
    key: "about",
    title: "About you",
    blurb: "A little context helps us suggest people and groups near you.",
  },
  {
    key: "interests",
    title: "Interests",
    blurb: "Optional, but it's what we use to show you posts worth reading.",
  },
];

/**
 * One source of truth for the password.
 *
 * The old form showed five red crosses but only enforced three of them, so
 * you could be told your password was wrong in two ways and still be let
 * through — or give up trying to satisfy rules that were never checked.
 * `required` is what actually blocks; the rest only make it stronger, and the
 * UI says so.
 */
const PASSWORD_RULES = [
  { id: "len", label: "8 characters or more", required: true, test: (p) => p.length >= 8 },
  { id: "letter", label: "A letter", required: true, test: (p) => /[a-zA-Z]/.test(p) },
  { id: "digit", label: "A number", required: true, test: (p) => /\d/.test(p) },
  { id: "upper", label: "A capital letter", required: false, test: (p) => /[A-Z]/.test(p) },
  { id: "symbol", label: "A symbol, like ! or ?", required: false, test: (p) => /[^A-Za-z0-9]/.test(p) },
];

const INTERESTS = [
  { id: "music", label: "Music", emoji: "🎵" },
  { id: "sports", label: "Sports", emoji: "⚽" },
  { id: "tech", label: "Tech & Innovation", emoji: "💻" },
  { id: "art", label: "Art & Design", emoji: "🎨" },
  { id: "fitness", label: "Fitness & Health", emoji: "🏋️" },
  { id: "travel", label: "Travel", emoji: "✈️" },
  { id: "reading", label: "Books & Reading", emoji: "📚" },
  { id: "cooking", label: "Cooking & Food", emoji: "🍳" },
  { id: "photography", label: "Photography", emoji: "📷" },
  { id: "gaming", label: "Gaming", emoji: "🎮" },
  { id: "volunteering", label: "Volunteering", emoji: "🤝" },
  { id: "entrepreneurship", label: "Entrepreneurship", emoji: "🚀" },
  { id: "nature", label: "Nature & Outdoors", emoji: "🌿" },
  { id: "mental_health", label: "Mental Wellness", emoji: "🧘" },
  { id: "movies", label: "Movies & TV", emoji: "🎬" },
  { id: "fashion", label: "Fashion & Style", emoji: "👗" },
];

/** Which step owns each field, so a server error sends you back to it. */
const FIELD_STEP = {
  name: 0, email: 0, password: 0, confirmPassword: 0,
  username: 1, profilePicUrl: 1,
  dob: 2, age: 2, gender: 2, occupation: 2, location: 2,
  interests: 3, bio: 3,
};

const GENDERS = ["Male", "Female", "Prefer not to say"];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

const DRAFT_KEY = "sc:signup-draft";
const RESEND_COOLDOWN = 45;

const yearsAgo = (years) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d.toISOString().slice(0, 10);
};
/** Bounds the date picker, so it opens somewhere sensible for a birthday
 *  instead of on today's date. */
const DOB_MAX = yearsAgo(13);
const DOB_MIN = yearsAgo(120);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Usernames are stored lowercase, so we only ever deal in lowercase. */
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;

const ageFrom = (iso) => {
  const birth = new Date(iso);
  if (Number.isNaN(birth.getTime())) return NaN;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age;
};

/* ═══════════════════════════════════════════════════════════════════
   Validation — pure and synchronous, so it can run on every blur
   without a network round trip. Availability checks are separate.
   ═══════════════════════════════════════════════════════════════════ */

function validateStep(step, d) {
  const e = {};

  if (step === 0) {
    const name = d.name.trim();
    if (!name) e.name = "Please tell us your name";
    else if (!/^[A-Za-z\s'-]+$/.test(name)) e.name = "Letters only — no numbers or symbols";
    else if (name.split(/\s+/).length < 2) e.name = "Please add your last name too";
    else if (name.length < 3 || name.length > 50) e.name = "Between 3 and 50 characters";

    const email = d.email.trim();
    if (!email) e.email = "We need an email to send your code to";
    else if (!EMAIL_RE.test(email)) e.email = "That doesn't look like an email address";

    if (!d.password) e.password = "Please choose a password";
    else {
      const missing = PASSWORD_RULES.filter((r) => r.required && !r.test(d.password));
      if (missing.length) {
        e.password = `Still needs: ${missing.map((r) => r.label.toLowerCase()).join(", ")}`;
      }
    }

    if (!d.confirmPassword) e.confirmPassword = "Type your password once more";
    else if (d.password !== d.confirmPassword) e.confirmPassword = "These two don't match";
  }

  if (step === 1) {
    const u = d.username;
    if (!u) e.username = "Pick a handle so people can find you";
    else if (u.length < 3) e.username = "At least 3 characters";
    else if (u.length > 15) e.username = "15 characters at most";
    else if (!USERNAME_RE.test(u)) {
      e.username = "Letters, numbers, dots and underscores — starting and ending with a letter or number";
    } else if (u.includes("..")) e.username = "No two dots in a row";
  }

  if (step === 2) {
    if (!d.dob) e.dob = "Your date of birth is required";
    else {
      const age = ageFrom(d.dob);
      if (Number.isNaN(age)) e.dob = "That isn't a real date";
      else if (age < 13) e.dob = "You need to be 13 or older to join";
      else if (age > 120) e.dob = "Please check the year";
    }
    if (!d.gender) e.gender = "Please choose one";
    const occ = d.occupation.trim();
    if (occ && (occ.length < 2 || occ.length > 50)) e.occupation = "Between 2 and 50 characters";
    const loc = d.location.trim();
    if (loc && loc.length < 2) e.location = "Please give a real place, or leave it empty";
  }

  if (step === 3) {
    const bio = d.bio.trim();
    if (bio && bio.length < 10) e.bio = "A few more words — at least 10 characters";
    else if (bio.length > 500) e.bio = "500 characters at most";
  }

  return e;
}

/* ═══════════════════════════════════════════════════════════════════
   Pieces
   ═══════════════════════════════════════════════════════════════════ */

/** A labelled field with its own error, announced to screen readers. */
const Field = ({ id, label, optional, hint, error, children }) => (
  <div className={`sf-field-group${error ? " sf-field-invalid" : ""}`}>
    <label className="sf-label" htmlFor={id}>
      {label}
      {optional && <span className="sf-optional">(optional)</span>}
    </label>
    {children}
    {error ? (
      <p className="sf-error" id={`${id}-error`} role="alert">
        <AlertCircle size={12} aria-hidden="true" />
        {error}
      </p>
    ) : (
      hint && <p className="sf-field-hint">{hint}</p>
    )}
  </div>
);

const RuleRow = ({ met, label, required }) => (
  <div className={`sf-val-item ${met ? "sf-val-valid" : required ? "sf-val-invalid" : "sf-val-bonus"}`}>
    <span className="sf-val-icon" aria-hidden="true">
      {met ? <Check size={11} /> : required ? <X size={11} /> : "+"}
    </span>
    <span>{label}</span>
    {!required && !met && <span className="sf-val-tag">stronger</span>}
  </div>
);

/**
 * Gender picker. Keyboard-operable, which the old one wasn't: it was a div
 * that only answered to a mouse, so nobody on a keyboard could get past it.
 */
const GenderSelect = ({ value, error, onChange }) => {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => Math.max(0, GENDERS.indexOf(value)));
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const pick = (opt) => { onChange(opt); setOpen(false); };

  const onKeyDown = (e) => {
    if (e.key === "Escape") { setOpen(false); return; }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (open) pick(GENDERS[cursor]);
      else setOpen(true);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setCursor((c) => (c + (e.key === "ArrowDown" ? 1 : GENDERS.length - 1)) % GENDERS.length);
    }
  };

  return (
    <div className="sf-select-wrap" ref={ref}>
      <button
        type="button"
        id="sf-gender"
        className="sf-select-btn"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={Boolean(error)}
      >
        <span className={value ? "sf-select-value" : "sf-select-placeholder"}>
          {value || "Choose one"}
        </span>
        <ChevronDown size={15} className={`sf-loc-chevron ${open ? "sf-loc-chevron-open" : ""}`} />
      </button>
      {open && (
        <div className="sf-loc-dropdown" role="listbox" aria-label="Gender">
          {GENDERS.map((opt, i) => (
            <button
              key={opt}
              type="button"
              role="option"
              aria-selected={value === opt}
              className={`sf-loc-option ${value === opt ? "sf-loc-option-selected" : ""}${i === cursor ? " sf-loc-option-cursor" : ""}`}
              onMouseEnter={() => setCursor(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(opt); }}
            >
              <span>{opt}</span>
              {value === opt && <Check size={12} className="sf-loc-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Interest chips.
 *
 * Selection is a Set, so deciding whether a chip is on is one lookup instead
 * of splitting a comma-separated string and scanning it for every chip on
 * every render. Memoised too, so typing elsewhere doesn't re-render all
 * sixteen.
 */
const InterestChips = memo(function InterestChips({ chosen, onToggle }) {
  return (
    <div className="sf-chips-wrap">
      <div className="sf-chips-grid">
        {INTERESTS.map(({ id, label, emoji }) => {
          const on = chosen.has(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(id)}
              className={`sf-chip ${on ? "sf-chip-on" : "sf-chip-off"}`}
            >
              <span className="sf-chip-emoji" aria-hidden="true">{emoji}</span>
              <span>{label}</span>
              {on && <span className="sf-chip-check"><Check size={10} /></span>}
            </button>
          );
        })}
      </div>
      <p className="sf-chips-count">
        {chosen.size === 0 ? "Nothing picked yet — that's fine" : `${chosen.size} picked`}
      </p>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════
   The form
   ═══════════════════════════════════════════════════════════════════ */

const BLANK = {
  name: "", username: "", email: "", password: "", confirmPassword: "",
  occupation: "", dob: "", gender: "", location: "", bio: "", profilePicUrl: "",
};

/**
 * What a draft may hold. An allowlist, not "everything except the
 * passwords": a field added later shouldn't start being written to storage
 * just because nobody remembered to exclude it.
 */
const DRAFT_FIELDS = [
  "name", "username", "email", "occupation",
  "dob", "gender", "location", "bio", "profilePicUrl",
];
const draftOf = (d) => {
  const out = {};
  for (const key of DRAFT_FIELDS) out[key] = d[key];
  return out;
};

const SignUpForm = ({ onSwitchToLogin, showAlert }) => {
  const { login } = useAuth();

  const [stage, setStage] = useState("form"); // "form" | "verify"
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [formData, setFormData] = useState(BLANK);
  const [interests, setInterests] = useState([]);
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(""); // "" | "step" | "register" | "verify" | "resend" | "upload"
  const [userId, setUserId] = useState(null);
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [localPreview, setLocalPreview] = useState("");

  // "" | "checking" | "free" | "taken" | "unknown"
  const [handleState, setHandleState] = useState("");
  const [emailState, setEmailState] = useState("");

  const fileRef = useRef(null);
  const fieldRefs = useRef({});
  const previewRef = useRef("");
  /** Answers we've already paid for, so pressing Continue twice is free. */
  const takenCache = useRef({ username: new Map(), email: new Map() });
  const debounceRef = useRef(null);
  const restoredRef = useRef(false);
  /** The handle as last typed, so a slow answer can tell whether it's
   *  still the one being asked about. */
  const latestHandleRef = useRef("");

  const chosen = useMemo(() => new Set(interests), [interests]);
  const pwRules = useMemo(
    () => PASSWORD_RULES.map((r) => ({ ...r, met: r.test(formData.password) })),
    [formData.password]
  );
  const pwScore = useMemo(() => pwRules.filter((r) => r.met).length, [pwRules]);

  /* ── Draft: a reload mid-signup shouldn't cost four steps of typing ── */
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
      if (!saved?.data) return;
      setFormData((prev) => ({ ...prev, ...saved.data }));
      setInterests(Array.isArray(saved.interests) ? saved.interests : []);
      if (typeof saved.step === "number") setStep(Math.min(saved.step, STEPS.length - 1));
    } catch {
      /* nothing saved, or storage is blocked */
    }
  }, []);

  useEffect(() => {
    if (!restoredRef.current || stage !== "form") return;
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ data: draftOf(formData), interests, step })
      );
    } catch {
      /* private mode — the draft is a convenience, not a requirement */
    }
  }, [formData, interests, step, stage]);

  /* ── Object URLs are memory until revoked ───────────────────────── */
  useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current); }, []);

  /* ── Resend cooldown ────────────────────────────────────────────── */
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  /* ── Field plumbing ─────────────────────────────────────────────── */

  const setField = useCallback((name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
    // Clearing as you type beats leaving a stale complaint under the box.
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  }, []);

  const handleChange = useCallback((e) => setField(e.target.name, e.target.value), [setField]);

  /** Validate just this field when you leave it, not the whole step. */
  const handleBlur = useCallback(
    (e) => {
      const { name } = e.target;
      const stepErrors = validateStep(step, { ...BLANK, ...formData });
      if (stepErrors[name]) setErrors((prev) => ({ ...prev, [name]: stepErrors[name] }));
    },
    [step, formData]
  );

  const toggleInterest = useCallback((id) => {
    setInterests((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  /* ── Is this handle free? Live, debounced, and cached ───────────── */

  const onUsernameChange = useCallback((e) => {
    // Stored lowercase on the server, so normalise here: otherwise "Amara"
    // reports free, saves as "amara", and collides with an existing handle.
    const next = e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, "").slice(0, 15);
    latestHandleRef.current = next;
    setField("username", next);
    setHandleState("");

    clearTimeout(debounceRef.current);
    if (next.length < 3 || !USERNAME_RE.test(next)) return;

    const cached = takenCache.current.username.get(next);
    if (cached !== undefined) { setHandleState(cached ? "taken" : "free"); return; }

    setHandleState("checking");
    debounceRef.current = setTimeout(async () => {
      try {
        const { data } = await axios.get(`${API}api/auth/check-username/${next}`);
        takenCache.current.username.set(next, Boolean(data.exists));
        // Don't let a slow answer overwrite a newer keystroke.
        if (latestHandleRef.current === next) {
          setHandleState(data.exists ? "taken" : "free");
        }
      } catch {
        // A failed check is not a taken handle. Say nothing and let the
        // server be the judge at the end.
        setHandleState("unknown");
      }
    }, 450);
  }, [setField]);

  /**
   * Is this email already registered? Checked when you leave the box.
   *
   * `check-email` answers 409 when the address is taken, which axios throws
   * on — so a dropped connection used to be reported as "already
   * registered". We only block on a real 409 now.
   */
  const checkEmail = useCallback(async (raw) => {
    const email = raw.trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email)) return null;

    const cached = takenCache.current.email.get(email);
    if (cached !== undefined) return cached;

    setEmailState("checking");
    try {
      await axios.post(`${API}api/auth/check-email`, { email });
      takenCache.current.email.set(email, false);
      setEmailState("free");
      return false;
    } catch (err) {
      if (err.response?.status === 409) {
        takenCache.current.email.set(email, true);
        setEmailState("taken");
        return true;
      }
      setEmailState("unknown"); // couldn't tell — don't stand in the way
      return null;
    }
  }, []);

  const onEmailBlur = useCallback(
    async (e) => {
      handleBlur(e);
      const taken = await checkEmail(e.target.value);
      if (taken) setErrors((prev) => ({ ...prev, email: "That email already has an account" }));
    },
    [handleBlur, checkEmail]
  );

  /* ── Profile photo ──────────────────────────────────────────────── */

  const handleImage = useCallback(
    async (e) => {
      const file = e.target.files?.[0];
      e.target.value = ""; // so picking the same file again still fires
      if (!file) return;

      // The old form promised "max 5MB" and then checked nothing, so an
      // oversized file failed minutes later, server-side.
      if (!IMAGE_TYPES.includes(file.type)) {
        setErrors((p) => ({ ...p, profilePicUrl: "JPG, PNG, GIF or WebP only" }));
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        const mb = (file.size / 1024 / 1024).toFixed(1);
        setErrors((p) => ({ ...p, profilePicUrl: `That's ${mb}MB — 5MB is the limit` }));
        return;
      }
      setErrors((p) => ({ ...p, profilePicUrl: undefined }));

      // Show it straight away, locally, instead of a spinner over nothing.
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = URL.createObjectURL(file);
      setLocalPreview(previewRef.current);

      const body = new FormData();
      body.append("profilePic", file);
      setBusy("upload");
      try {
        const { data } = await axios.post(`${API}api/auth/upload-image`, body, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        setField("profilePicUrl", data.url);
      } catch {
        setLocalPreview("");
        if (previewRef.current) { URL.revokeObjectURL(previewRef.current); previewRef.current = ""; }
        setErrors((p) => ({ ...p, profilePicUrl: "Upload failed — check your connection and try again" }));
      } finally {
        setBusy("");
      }
    },
    [setField]
  );

  const clearImage = useCallback(() => {
    if (previewRef.current) { URL.revokeObjectURL(previewRef.current); previewRef.current = ""; }
    setLocalPreview("");
    setField("profilePicUrl", "");
  }, [setField]);

  /* ── Moving between steps ───────────────────────────────────────── */

  /** Show every problem at once and put the cursor in the first one. */
  const surface = useCallback((found) => {
    setErrors(found);
    const first = Object.keys(found).find((k) => found[k]);
    const el = first && fieldRefs.current[first];
    if (el?.focus) el.focus({ preventScroll: true });
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, []);

  const submitAccount = useCallback(async () => {
    setBusy("register");
    try {
      // Whatever we already know — never a prompt here; the consent bar asks
      // once there's an app behind it to explain why.
      const { latitude, longitude, city, country } = await location({ ask: false });
      // Spelled out rather than spreading formData: the confirmation copy of
      // the password has no business on the wire, and this way a field added
      // to the form later can't be sent by accident.
      const { data } = await axios.post(`${API}api/auth/register`, {
        name: formData.name.trim(),
        username: formData.username.trim().toLowerCase(),
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        dob: formData.dob,
        gender: formData.gender,
        occupation: formData.occupation.trim(),
        location: formData.location.trim(),
        bio: formData.bio.trim(),
        profilePicUrl: formData.profilePicUrl,
        interests: interests.join(", "),
        currentCity: city,
        country,
        latitude,
        longitude,
      });
      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      setUserId(data.userId);
      setStage("verify");
      setCooldown(RESEND_COOLDOWN);
      showAlert(data.message || "Account created — check your email for the code.", "success");
    } catch (err) {
      const serverErrors = err.response?.data?.errors;
      if (serverErrors && typeof serverErrors === "object") {
        // Map them onto the fields and go back to the earliest step that
        // owns one, rather than a wall of text in a toast.
        const mapped = {};
        let target = STEPS.length - 1;
        for (const [field, message] of Object.entries(serverErrors)) {
          const key = field === "age" ? "dob" : field;
          mapped[key] = message;
          target = Math.min(target, FIELD_STEP[key] ?? target);
        }
        setDirection(-1);
        setStep(target);
        setErrors(mapped);
        showAlert("Please check the highlighted details.", "error");
      } else {
        showAlert(
          err.response?.data?.message || err.response?.data?.error || "Couldn't create your account. Try again.",
          "error"
        );
      }
    } finally {
      setBusy("");
    }
  }, [formData, interests, showAlert]);

  const handleNext = useCallback(async () => {
    if (busy) return;

    const found = validateStep(step, formData);
    if (Object.keys(found).length) { surface(found); return; }

    // Only now spend a request, and only when the answer isn't already known.
    if (step === 0) {
      setBusy("step");
      const taken = await checkEmail(formData.email);
      setBusy("");
      if (taken) { surface({ email: "That email already has an account" }); return; }
    }
    if (step === 1) {
      if (handleState === "taken") { surface({ username: "That handle is taken — try another" }); return; }
      // "checking" means a debounce is still pending; rather than make the
      // button look broken, ask outright (the answer is cached either way).
      if (handleState !== "free") {
        setBusy("step");
        const cached = takenCache.current.username.get(formData.username);
        let exists = cached;
        if (exists === undefined) {
          try {
            const { data } = await axios.get(`${API}api/auth/check-username/${formData.username}`);
            exists = Boolean(data.exists);
            takenCache.current.username.set(formData.username, exists);
          } catch {
            exists = false; // can't tell; the server rejects a clash anyway
          }
        }
        setBusy("");
        if (exists) { surface({ username: "That handle is taken — try another" }); return; }
      }
    }

    if (step < STEPS.length - 1) {
      setDirection(1);
      setStep((s) => s + 1);
      return;
    }
    await submitAccount();
  }, [busy, step, formData, handleState, checkEmail, surface, submitAccount]);

  const handleBack = useCallback(() => {
    if (busy) return;
    setDirection(-1);
    setStep((s) => Math.max(0, s - 1));
  }, [busy]);

  /** Enter should move you on, as it would in any other form. */
  const onFormKeyDown = useCallback(
    (e) => {
      if (e.key !== "Enter" || e.target.tagName === "TEXTAREA") return;
      e.preventDefault();
      handleNext();
    },
    [handleNext]
  );

  /* ── Verifying the email ────────────────────────────────────────── */

  const verify = useCallback(
    async (code = otp) => {
      if (code.length !== 6 || busy) return;
      setBusy("verify");
      try {
        const { data } = await axios.post(`${API}api/auth/verify-otp`, { userId, otp: code });
        if (data.success) {
          showAlert(data.message || "You're in. Welcome!", "success");
          login(data.user, data.token);
        } else {
          setErrors({ otp: data.message || "That code didn't work" });
          setOtp("");
        }
      } catch (err) {
        setErrors({ otp: err.response?.data?.message || "That code didn't work" });
        setOtp("");
      } finally {
        setBusy("");
      }
    },
    [otp, busy, userId, login, showAlert]
  );

  const onOtpChange = useCallback(
    (e) => {
      const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
      setOtp(digits);
      setErrors((p) => (p.otp ? { ...p, otp: undefined } : p));
      // Six digits in — no reason to make anyone reach for a button.
      if (digits.length === 6) verify(digits);
    },
    [verify]
  );

  const resend = useCallback(async () => {
    if (cooldown > 0 || busy) return;
    setBusy("resend");
    try {
      const { data } = await axios.post(`${API}api/auth/resend-otp`, { userId });
      showAlert(data.message || "A new code is on its way.", "success");
      setCooldown(RESEND_COOLDOWN);
    } catch (err) {
      showAlert(err.response?.data?.message || "Couldn't resend the code.", "error");
    } finally {
      setBusy("");
    }
  }, [cooldown, busy, userId, showAlert]);

  /* ── Render ─────────────────────────────────────────────────────── */

  const register = (name) => (el) => { fieldRefs.current[name] = el; };
  const photo = localPreview || formData.profilePicUrl;
  const verifying = stage === "verify";
  const nodeCount = STEPS.length + 1; // the fifth node is "Verify"
  const activeNode = verifying ? STEPS.length : step;

  return (
    <div className="sf-root">
      {busy === "register" && <Loading text="Creating your account…" />}

      {/* ── Progress ── */}
      <div className="sf-spine" role="group" aria-label={`Step ${activeNode + 1} of ${nodeCount}`}>
        {Array.from({ length: nodeCount }, (_, i) => (
          <React.Fragment key={i}>
            <div
              className={`sf-spine-node ${
                i < activeNode ? "sf-spine-done" : i === activeNode ? "sf-spine-active" : "sf-spine-pending"
              }`}
            >
              {i < activeNode ? <Check size={11} /> : <span>{i + 1}</span>}
            </div>
            {i < nodeCount - 1 && <div className={`sf-spine-bar ${i < activeNode ? "sf-spine-bar-done" : ""}`} />}
          </React.Fragment>
        ))}
      </div>

      <div className="sf-step-head">
        <p className="sf-step-label">{verifying ? "Verify your email" : STEPS[step].title}</p>
        <p className="sf-step-blurb">
          {verifying ? "One code and you're done." : STEPS[step].blurb}
        </p>
      </div>

      <AnimatePresence mode="wait" custom={direction}>
        <motion.div
          key={verifying ? "verify" : step}
          custom={direction}
          initial={{ x: direction > 0 ? 50 : -50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: direction > 0 ? -50 : 50, opacity: 0 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="sf-form"
          onKeyDown={verifying ? undefined : onFormKeyDown}
        >
          {/* ═══ Step 1 — the account ═══ */}
          {!verifying && step === 0 && (
            <div className="sf-fields">
              <Field id="sf-name" label="Full name" error={errors.name}>
                <input
                  id="sf-name" name="name" type="text" ref={register("name")}
                  placeholder="e.g. Amara Johnson" value={formData.name}
                  onChange={handleChange} onBlur={handleBlur}
                  className="sf-input" autoComplete="name"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "sf-name-error" : undefined}
                />
              </Field>

              <Field
                id="sf-email" label="Email address" error={errors.email}
                hint={
                  emailState === "checking" ? "Checking…"
                  : emailState === "free" ? "Looks good — your code will go here"
                  : "We'll send a 6-digit code here to confirm it's you"
                }
              >
                <input
                  id="sf-email" name="email" type="email" ref={register("email")}
                  placeholder="you@example.com" value={formData.email}
                  onChange={handleChange} onBlur={onEmailBlur}
                  className="sf-input" autoComplete="email" inputMode="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "sf-email-error" : undefined}
                />
              </Field>

              <Field id="sf-password" label="Password" error={errors.password}>
                <div className="sf-pw-wrap">
                  <input
                    id="sf-password" name="password" ref={register("password")}
                    type={showPassword ? "text" : "password"}
                    placeholder="Choose something only you'd guess"
                    value={formData.password} onChange={handleChange} onBlur={handleBlur}
                    className="sf-input sf-input-pw" autoComplete="new-password"
                    aria-invalid={Boolean(errors.password)}
                  />
                  <button
                    type="button" className="sf-pw-toggle"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>

                {formData.password.length > 0 && (
                  <>
                    <div className="sf-pw-meter" aria-hidden="true">
                      <span className={`sf-pw-meter-fill sf-pw-s${pwScore}`} />
                    </div>
                    <div className="sf-pw-checks">
                      {pwRules.map((r) => (
                        <RuleRow key={r.id} met={r.met} label={r.label} required={r.required} />
                      ))}
                    </div>
                  </>
                )}
              </Field>

              <Field id="sf-confirm" label="Confirm password" error={errors.confirmPassword}>
                <input
                  id="sf-confirm" name="confirmPassword" type="password" ref={register("confirmPassword")}
                  placeholder="Type it once more" value={formData.confirmPassword}
                  onChange={handleChange} onBlur={handleBlur}
                  className="sf-input" autoComplete="new-password"
                  aria-invalid={Boolean(errors.confirmPassword)}
                />
                {formData.confirmPassword.length > 0 && !errors.confirmPassword && (
                  <p className={`sf-match ${formData.password === formData.confirmPassword ? "is-ok" : "is-no"}`}>
                    {formData.password === formData.confirmPassword ? (
                      <><Check size={12} /> They match</>
                    ) : (
                      <><X size={12} /> Not the same yet</>
                    )}
                  </p>
                )}
              </Field>
            </div>
          )}

          {/* ═══ Step 2 — handle and photo ═══ */}
          {!verifying && step === 1 && (
            <div className="sf-fields">
              <Field
                id="sf-username" label="Your handle" error={errors.username}
                hint="3–15 characters. Letters, numbers, dots and underscores."
              >
                <div className="sf-username-wrap">
                  <span className="sf-username-prefix" aria-hidden="true">@</span>
                  <input
                    id="sf-username" name="username" type="text" ref={register("username")}
                    placeholder="yourhandle" value={formData.username}
                    onChange={onUsernameChange} onBlur={handleBlur}
                    className="sf-input sf-input-username" autoComplete="username"
                    autoCapitalize="none" spellCheck={false}
                    aria-invalid={Boolean(errors.username)}
                  />
                  <span className="sf-handle-state" aria-live="polite">
                    {handleState === "checking" && <Loader2 size={15} className="sf-spin" />}
                    {handleState === "free" && <Check size={15} className="sf-ok" />}
                    {handleState === "taken" && <X size={15} className="sf-no" />}
                  </span>
                </div>
                {handleState === "free" && (
                  <p className="sf-match is-ok"><Check size={12} /> @{formData.username} is yours</p>
                )}
                {handleState === "taken" && (
                  <p className="sf-match is-no"><X size={12} /> @{formData.username} is already taken</p>
                )}
              </Field>

              <Field
                id="sf-photo" label="Profile photo" optional error={errors.profilePicUrl}
                hint="JPG, PNG, GIF or WebP — up to 5MB"
              >
                {!photo ? (
                  <label className="sf-upload-zone" htmlFor="sf-photo">
                    <span className="sf-upload-icon" aria-hidden="true"><Upload size={20} /></span>
                    <span className="sf-upload-label">
                      {busy === "upload" ? "Uploading…" : "Tap to choose a photo"}
                    </span>
                    <span className="sf-upload-sub">You can always add one later</span>
                    <input
                      id="sf-photo" ref={fileRef} type="file" accept="image/*"
                      onChange={handleImage} className="sf-upload-input"
                    />
                  </label>
                ) : (
                  <div className="sf-avatar-preview">
                    <ProfileAvatar user={{ profilePicUrl: photo, name: formData.name }} size={80} />
                    {busy === "upload" && (
                      <span className="sf-avatar-busy" aria-label="Uploading">
                        <Loader2 size={18} className="sf-spin" />
                      </span>
                    )}
                    <button
                      type="button" onClick={clearImage}
                      className="sf-avatar-remove" aria-label="Remove photo"
                    >
                      ×
                    </button>
                  </div>
                )}
              </Field>
            </div>
          )}

          {/* ═══ Step 3 — about you ═══ */}
          {!verifying && step === 2 && (
            <div className="sf-fields">
              <Field
                id="sf-dob" label="Date of birth" error={errors.dob}
                hint="Only your age group is ever shown — never the date."
              >
                <input
                  id="sf-dob" name="dob" type="date" ref={register("dob")}
                  min={DOB_MIN} max={DOB_MAX}
                  value={formData.dob} onChange={handleChange} onBlur={handleBlur}
                  className="sf-input sf-input-date"
                  aria-invalid={Boolean(errors.dob)}
                />
              </Field>

              <Field id="sf-gender" label="Gender" error={errors.gender}>
                <GenderSelect
                  value={formData.gender}
                  error={errors.gender}
                  onChange={(val) => setField("gender", val)}
                />
              </Field>

              <Field id="sf-occupation" label="What you do" optional error={errors.occupation}>
                <input
                  id="sf-occupation" name="occupation" ref={register("occupation")}
                  placeholder="e.g. Student, Teacher, Engineer"
                  value={formData.occupation} onChange={handleChange} onBlur={handleBlur}
                  className="sf-input"
                  aria-invalid={Boolean(errors.occupation)}
                />
              </Field>

              <Field id="sf-location" label="Where you are" optional error={errors.location}>
                <LocationDropdown
                  value={formData.location}
                  onChange={(val) => setField("location", val)}
                />
              </Field>
            </div>
          )}

          {/* ═══ Step 4 — interests and bio ═══ */}
          {!verifying && step === 3 && (
            <div className="sf-fields">
              <Field id="sf-interests" label="What you're into" optional>
                <InterestChips chosen={chosen} onToggle={toggleInterest} />
              </Field>

              <Field
                id="sf-bio" label="A short bio" optional error={errors.bio}
                hint="A sentence or two is plenty."
              >
                <textarea
                  id="sf-bio" name="bio" ref={register("bio")} rows={4}
                  placeholder="Tell people a little about yourself…"
                  value={formData.bio} onChange={handleChange} onBlur={handleBlur}
                  className="sf-textarea" maxLength={500}
                  aria-invalid={Boolean(errors.bio)}
                />
                <p className={`sf-char-count${formData.bio.length > 470 ? " is-near" : ""}`}>
                  {formData.bio.length}/500
                </p>
              </Field>
            </div>
          )}

          {/* ═══ Verify ═══ */}
          {verifying && (
            <div className="sf-otp-section">
              <span className="sf-otp-icon" aria-hidden="true"><Mail size={26} /></span>
              <p className="sf-otp-title">Check your email</p>
              <p className="sf-otp-sub">
                We sent a 6-digit code to <strong>{formData.email}</strong>
              </p>

              <div className="sf-otp-inputs">
                <input
                  name="otp" value={otp} onChange={onOtpChange}
                  // A numeric keypad on phones, and iOS/Android will offer the
                  // code from the email automatically.
                  type="text" inputMode="numeric" autoComplete="one-time-code"
                  pattern="\d{6}" maxLength={6} autoFocus
                  placeholder="000000" className="sf-input sf-input-otp"
                  aria-label="6-digit code" aria-invalid={Boolean(errors.otp)}
                />
                <div className="sf-otp-pips" aria-hidden="true">
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} className={`sf-otp-pip${i < otp.length ? " is-filled" : ""}`} />
                  ))}
                </div>
              </div>

              {errors.otp && (
                <p className="sf-error sf-error-center" role="alert">
                  <AlertCircle size={12} aria-hidden="true" />
                  {errors.otp}
                </p>
              )}

              <button
                type="button" className="sf-btn sf-btn-primary sf-btn-full"
                onClick={() => verify()}
                disabled={otp.length !== 6 || Boolean(busy)}
              >
                {busy === "verify" ? "Checking…" : "Verify and continue"}
              </button>

              <button
                type="button" className="sf-resend-btn"
                onClick={resend} disabled={cooldown > 0 || Boolean(busy)}
              >
                {cooldown > 0
                  ? `Resend the code in ${cooldown}s`
                  : busy === "resend"
                  ? "Sending…"
                  : "Didn't get it? Send another"}
              </button>
            </div>
          )}

          {/* ═══ Navigation ═══ */}
          {!verifying && (
            <div className="sf-nav">
              {step > 0 && (
                <button
                  type="button" onClick={handleBack}
                  className="sf-btn sf-btn-back" disabled={Boolean(busy)}
                >
                  ← Back
                </button>
              )}
              <button
                type="button" onClick={handleNext}
                className={`sf-btn sf-btn-primary ${step === 0 ? "sf-btn-full" : ""}`}
                disabled={Boolean(busy)}
              >
                {busy === "step" ? (
                  <><Loader2 size={15} className="sf-spin" /> Checking…</>
                ) : step < STEPS.length - 1 ? (
                  "Continue →"
                ) : (
                  "Create my account"
                )}
              </button>
            </div>
          )}

          {!verifying && (
            <p className="sf-switch">
              Already have an account?{" "}
              <button type="button" className="sf-switch-btn" onClick={onSwitchToLogin}>
                Log in
              </button>
            </p>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default SignUpForm;

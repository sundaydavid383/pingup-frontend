import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "../context/AuthContext";
import axios from "axios";
import {
  X, Image, Video as VideoIcon, Trash2, Headphones, Youtube, Link,
  AlertCircle, ArrowLeft, Mic, Square, Globe, Users, Lock, EyeOff, UploadCloud,
} from "lucide-react";
import CustomAlert from "../component/shared/CustomAlert";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import AudioMessage from "../component/shared/AudioMessage";
import { useNavigate } from "react-router-dom";
import "../styles/create-post.css";

const MAX_TEXT_LENGTH = 500;
const MAX_IMAGES = 4;
const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
const MAX_VIDEOS = 1;
const MAX_VIDEO_SIZE = 15 * 1024 * 1024;
const MAX_VIDEO_DURATION = 1040;
const MAX_AUDIO_SIZE = 10 * 1024 * 1024;
const MAX_RECORD_SECONDS = 300;
const DRAFT_KEY = "createPost_draft";

const AUDIENCE = [
  { value: "public",   label: "Public",   hint: "Anyone on SpringsCircle", Icon: Globe },
  { value: "friends",  label: "Circle",   hint: "People you're connected to", Icon: Users },
  { value: "unlisted", label: "Unlisted", hint: "Only people with the link", Icon: EyeOff },
  { value: "private",  label: "Only me",  hint: "Just for you", Icon: Lock },
];

/** Words too common to flag, even when the model weights them. */
const IGNORE_WORDS = new Set([
  "you", "are", "is", "he", "she", "they", "we", "i", "it", "a", "an", "the",
  "this", "that", "was", "be", "been", "being", "do", "does", "did", "have",
  "has", "had", "will", "would", "could", "should", "may", "might", "shall",
  "your", "my", "our", "his", "her", "its", "their", "guys", "people", "person",
  "one", "all", "some", "any", "here", "there", "where", "what", "who", "how",
  "not", "no", "yes", "just", "so", "very", "really", "like", "get", "go",
  "come", "know", "think", "want", "make", "see", "look", "use", "good", "well",
]);

const filterBadWords = (bad_words = []) =>
  bad_words.filter((w) => {
    const word = String(w?.word || "").toLowerCase();
    if (!word || IGNORE_WORDS.has(word)) return false;
    // A multi-word phrase needs to be weighted much higher to count.
    return word.includes(" ") ? w.weight >= 5 : w.weight >= 3.5;
  });

const fmtClock = (secs) => {
  const m = Math.floor(secs / 60);
  const s = String(secs % 60).padStart(2, "0");
  return `${m}:${s}`;
};

const CreatePost = () => {
  const { user, token } = useAuth();
  const navigate = useNavigate();

  const [content, setContent] = useState("");
  const [images, setImages] = useState([]);
  const [videos, setVideos] = useState([]);
  const [audio, setAudio] = useState(null);
  const [visibility, setVisibility] = useState("public");

  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [youtubeInput, setYoutubeInput] = useState("");
  const [youtubeError, setYoutubeError] = useState("");
  const [youtubePreview, setYoutubePreview] = useState(null);
  const [youtubeType, setYoutubeType] = useState(null);

  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadState, setUploadState] = useState("");
  const [alert, setAlert] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [draftNotice, setDraftNotice] = useState(false);

  const [toxicityLoading, setToxicityLoading] = useState(false);
  const [toxicityWarning, setToxicityWarning] = useState(null);
  const [toxicityExpanded, setToxicityExpanded] = useState(false);
  const skipToxicityRef = useRef(false);

  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const streamRef = useRef(null);
  const recordTimerRef = useRef(null);

  const abortControllerRef = useRef(null);
  const textareaRef = useRef(null);
  const ytInputRef = useRef(null);
  const dragDepth = useRef(0);

  const showAlert = useCallback((message, type = "info") => setAlert({ message, type }), []);

  /* ── Blob URLs: created once per file and revoked on removal ──────
     Building them inline during render leaks a URL on every keystroke. */
  const imageUrls = useMemo(() => images.map((f) => URL.createObjectURL(f)), [images]);
  const videoUrls = useMemo(() => videos.map((f) => URL.createObjectURL(f)), [videos]);
  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio) : null), [audio]);

  useEffect(() => () => imageUrls.forEach(URL.revokeObjectURL), [imageUrls]);
  useEffect(() => () => videoUrls.forEach(URL.revokeObjectURL), [videoUrls]);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  /* ── Draft (text + YouTube only; files can't be serialised) ─────── */
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (!saved) return;
      const draft = JSON.parse(saved);
      if (!draft?.content && !draft?.youtubeInput) return;
      setContent(draft.content || "");
      setYoutubeInput(draft.youtubeInput || "");
      setYoutubePreview(draft.youtubePreview || null);
      setYoutubeType(draft.youtubeType || null);
      if (draft.youtubePreview) setYoutubeOpen(true);
      setDraftNotice(true);
    } catch { /* corrupt draft — ignore */ }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (!content && !youtubeInput) { localStorage.removeItem(DRAFT_KEY); return; }
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          content, youtubeInput, youtubePreview, youtubeType, timestamp: Date.now(),
        }));
      } catch { /* storage full or blocked */ }
    }, 500);
    return () => clearTimeout(timer);
  }, [content, youtubeInput, youtubePreview, youtubeType]);

  const clearDraft = useCallback(() => {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }, []);

  /* ── YouTube parsing ───────────────────────────────────────────── */
  const extractVideoId = (input) => {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
      /youtube\.com\/watch\?.*v=([a-zA-Z0-9_-]{11})/,
    ];
    for (const p of patterns) {
      const m = input.match(p);
      if (m?.[1]) return m[1];
    }
    return null;
  };

  const handleYoutubeInputChange = (e) => {
    const value = e.target.value;
    setYoutubeInput(value);
    setYoutubeError("");
    if (!value.trim()) { setYoutubePreview(null); setYoutubeType(null); return; }

    const iframeMatch = value.match(/<iframe[^>]*src=["']([^"']*)["'][^>]*>/i);
    const fromIframe = iframeMatch ? extractVideoId(iframeMatch[1]) : null;
    const videoId = fromIframe || extractVideoId(value);

    if (videoId) {
      setYoutubePreview({
        videoId,
        embedUrl: `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`,
      });
      setYoutubeType(fromIframe ? "iframe" : "url");
    } else {
      setYoutubePreview(null);
      setYoutubeType(null);
      setYoutubeError("That doesn't look like a YouTube link or embed code.");
    }
  };

  const handleRemoveYoutube = () => {
    setYoutubeInput(""); setYoutubePreview(null); setYoutubeError(""); setYoutubeType(null);
  };

  /* ── Composer ──────────────────────────────────────────────────── */
  const autoResize = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const cap = Math.max(180, window.innerHeight * 0.45);
    el.style.height = `${Math.min(el.scrollHeight, cap)}px`;
    el.style.overflowY = el.scrollHeight > cap ? "auto" : "hidden";
  }, []);

  useEffect(() => { autoResize(); }, [content, autoResize]);

  /* Only cap the length while typing. Collapsing blank lines and trimming
     on every keystroke made it impossible to start a new paragraph —
     tidying belongs at submit time, not mid-sentence. */
  const handleTextChange = (e) => {
    setToxicityWarning(null);
    setContent(e.target.value.slice(0, MAX_TEXT_LENGTH));
  };

  /** Insert pasted text at the caret instead of appending to the end. */
  const handlePaste = (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    const pastedImages = files.filter((f) => f.type.startsWith("image/"));
    if (pastedImages.length) {
      e.preventDefault();
      addImages(pastedImages);
      return;
    }

    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();

    const el = textareaRef.current;
    const start = el?.selectionStart ?? content.length;
    const end = el?.selectionEnd ?? content.length;
    const next = (content.slice(0, start) + text + content.slice(end)).slice(0, MAX_TEXT_LENGTH);
    setContent(next);
    requestAnimationFrame(() => {
      const caret = Math.min(start + text.length, MAX_TEXT_LENGTH);
      el?.setSelectionRange(caret, caret);
    });
  };

  /* ── Media ─────────────────────────────────────────────────────── */
  const addImages = useCallback((files) => {
    if (!files.length) return;
    if (videos.length) return showAlert("Remove the video first — a post carries either images or one video.", "warning");
    if (youtubePreview) return showAlert("Remove the YouTube video first.", "warning");
    if (audio) return showAlert("Remove the voice note first.", "warning");

    const tooBig = files.find((f) => f.size > MAX_IMAGE_SIZE);
    if (tooBig) return showAlert(`${tooBig.name} is over 15MB.`, "warning");

    setImages((prev) => {
      const room = MAX_IMAGES - prev.length;
      if (room <= 0) { showAlert(`Up to ${MAX_IMAGES} images per post.`, "warning"); return prev; }
      if (files.length > room) showAlert(`Only the first ${room} image${room > 1 ? "s" : ""} were added — the limit is ${MAX_IMAGES}.`, "info");
      return [...prev, ...files.slice(0, room)];
    });
  }, [videos.length, youtubePreview, audio, showAlert]);

  const addVideo = useCallback((files) => {
    const file = files[0];
    if (!file) return;
    if (images.length) return showAlert("Remove the images first — a post carries either images or one video.", "warning");
    if (youtubePreview) return showAlert("Remove the YouTube video first.", "warning");
    if (audio) return showAlert("Remove the voice note first.", "warning");
    if (videos.length >= MAX_VIDEOS) return showAlert("One video per post.", "warning");
    if (file.size > MAX_VIDEO_SIZE) return showAlert(`${file.name} is over 15MB.`, "warning");

    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.src = URL.createObjectURL(file);
    probe.onloadedmetadata = () => {
      URL.revokeObjectURL(probe.src);
      if (probe.duration > MAX_VIDEO_DURATION) {
        showAlert(`Videos can be up to ${Math.floor(MAX_VIDEO_DURATION / 60)} minutes.`, "warning");
      } else {
        setVideos([file]);
      }
    };
    probe.onerror = () => {
      URL.revokeObjectURL(probe.src);
      showAlert("That video file couldn't be read.", "error");
    };
  }, [images.length, videos.length, youtubePreview, audio, showAlert]);

  const handleImageUpload = (e) => { addImages(Array.from(e.target.files)); e.target.value = ""; };
  const handleVideoUpload = (e) => { addVideo(Array.from(e.target.files)); e.target.value = ""; };

  const handleAudioUpload = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (youtubePreview) return showAlert("Remove the YouTube video first.", "warning");
    if (images.length || videos.length) return showAlert("Remove the images or video first.", "warning");
    if (file.size > MAX_AUDIO_SIZE) return showAlert("Audio files can be up to 10MB.", "warning");
    setAudio(file);
  };

  /* Drag a file anywhere onto the card. dragDepth survives the
     dragleave events fired when the pointer crosses child elements. */
  const onDragEnter = (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragOver = (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
  };
  const onDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const files = Array.from(e.dataTransfer?.files || []);
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    const vids = files.filter((f) => f.type.startsWith("video/"));
    const auds = files.filter((f) => f.type.startsWith("audio/"));
    if (imgs.length) addImages(imgs);
    else if (vids.length) addVideo(vids);
    else if (auds.length && auds[0].size <= MAX_AUDIO_SIZE) setAudio(auds[0]);
    else if (files.length) showAlert("Only images, video and audio can be attached.", "warning");
  };

  /* ── Recording ─────────────────────────────────────────────────── */
  const cleanupRecording = useCallback(() => {
    clearInterval(recordTimerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => {
    cleanupRecording();
    abortControllerRef.current?.abort();
  }, [cleanupRecording]);

  const stopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
    clearInterval(recordTimerRef.current);
    setRecording(false);
  }, []);

  const startRecording = async () => {
    if (images.length || videos.length) return showAlert("Remove the images or video first.", "warning");
    if (youtubePreview) return showAlert("Remove the YouTube video first.", "warning");
    if (audio) return showAlert("Remove the current voice note first.", "warning");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => { if (e.data.size) audioChunksRef.current.push(e.data); };
      recorder.onstop = () => {
        cleanupRecording();
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size < 800) {
          showAlert("That recording was too short.", "warning");
        } else {
          setAudio(new File([blob], `recording_${Date.now()}.webm`, { type: "audio/webm" }));
        }
        setRecordSecs(0);
      };

      recorder.start();
      setRecording(true);
      setRecordSecs(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSecs((s) => {
          if (s + 1 >= MAX_RECORD_SECONDS) { stopRecording(); return MAX_RECORD_SECONDS; }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      const denied = err?.name === "NotAllowedError" || err?.name === "SecurityError";
      showAlert(
        denied
          ? "Microphone access was blocked. Allow it for this site in your browser settings, then try again."
          : "No microphone was available.",
        "error"
      );
    }
  };

  /* ── Tone check ────────────────────────────────────────────────── */
  const checkToxicity = async (text) => {
    if (!text || text.trim().length < 3) return { clean: true };
    setToxicityLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await axios.post(
        "https://detoxify-7my5.onrender.com/process/",
        { text: text.trim() },
        { signal: controller.signal }
      );
      const { toxicity, score, bad_words } = res.data;
      if (toxicity) return { clean: false, score, bad_words: filterBadWords(bad_words) };
      return { clean: true };
    } catch {
      // Cold start, CORS, offline — never block a post on the checker.
      return { clean: true };
    } finally {
      clearTimeout(timeoutId);
      setToxicityLoading(false);
    }
  };

  /* ── Submit ────────────────────────────────────────────────────── */
  const hasSomething = Boolean(
    content.trim() || images.length || videos.length || audio || youtubePreview
  );

  const handleSubmit = async () => {
    if (recording) return showAlert("Stop the recording first.", "warning");
    if (!hasSomething) return showAlert("Write something or attach a photo, video or voice note.", "warning");

    // Tidy the text now, not while the person is typing.
    const cleaned = content.replace(/\n{3,}/g, "\n\n").trim();

    if (cleaned.length > 2 && !skipToxicityRef.current) {
      const result = await checkToxicity(cleaned);
      if (!result.clean) {
        setToxicityWarning({ score: result.score, bad_words: result.bad_words });
        setToxicityExpanded(true);
        return;
      }
    }
    skipToxicityRef.current = false;
    setToxicityWarning(null);
    setLoading(true);

    abortControllerRef.current = new AbortController();
    try {
      const formData = new FormData();
      formData.append("content", cleaned);
      formData.append("visibility", visibility);
      if (user?.locationCoords) {
        const { coordinates } = user.locationCoords;
        formData.append("location", JSON.stringify({
          coords: { type: "Point", coordinates },
          city: user.currentCity,
          country: user.country,
        }));
      }
      images.forEach((f) => formData.append("media", f));
      videos.forEach((f) => formData.append("media", f));
      if (audio) formData.append("media", audio);
      if (youtubePreview) {
        formData.append("youtubeVideoId", youtubePreview.videoId);
        formData.append("youtubeEmbedUrl", youtubePreview.embedUrl);
        formData.append("youtubeType", youtubeType || "url");
      }

      const res = await axios.post(`${import.meta.env.VITE_SERVER}api/posts/add`, formData, {
        headers: { Authorization: `Bearer ${token}` },
        signal: abortControllerRef.current.signal,
        timeout: 0,
        onUploadProgress: (ev) => {
          if (!ev.total) return;
          const percent = Math.round((ev.loaded / ev.total) * 100);
          setUploadProgress(percent);
          setUploadState(percent < 100 ? "Uploading..." : "Processing...");
        },
      });

      if (res.status >= 200 && res.status < 300) {
        clearDraft();
        setContent(""); setImages([]); setVideos([]); setAudio(null);
        setVisibility("public");
        handleRemoveYoutube();
        sessionStorage.setItem("just_posted", JSON.stringify({
          post: res.data.post,
          timestamp: Date.now(),
        }));
        showAlert("Posted.", "success");
        // Straight back to the feed — the new post is already waiting there.
        setTimeout(() => navigate("/"), 700);
      } else {
        showAlert(res.data?.message || "Something went wrong.", "error");
      }
    } catch (err) {
      setUploadProgress(0);
      setUploadState("");
      if (axios.isCancel(err)) showAlert("Post cancelled.", "warning");
      else if (!navigator.onLine) showAlert("You're offline. Your text is saved as a draft.", "warning");
      else showAlert("Server error. Try again in a moment.", "error");
    } finally {
      setLoading(false);
    }
  };

  /* ⌘/Ctrl + Enter publishes, the way every other composer works. */
  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (!loading && !toxicityLoading) handleSubmit();
    }
  };

  const charPct = content.length / MAX_TEXT_LENGTH;
  const charClass = charPct >= 1 ? "at-limit" : charPct >= 0.85 ? "near-limit" : "";
  const audienceChoice = AUDIENCE.find((a) => a.value === visibility) || AUDIENCE[0];
  const AudienceIcon = audienceChoice.Icon;
  const busy = loading || toxicityLoading;

  return (
    <>
      <div className="cp-page">
        {alert && <div className="cp-dim" />}

        <div className="cp-inner">
          {/* Page header */}
          <div className="cp-head">
            <button
              type="button"
              className="cp-back"
              aria-label="Go back"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h1 className="cp-head-title">Create post</h1>
              <p className="cp-head-sub">Share a thought, or a moment, with your community.</p>
            </div>
          </div>

          {draftNotice && (
            <div className="cp-draft-note" role="status">
              <span>We kept your unfinished draft.</span>
              <button
                type="button"
                onClick={() => {
                  setContent(""); handleRemoveYoutube(); clearDraft(); setDraftNotice(false);
                }}
              >
                Start fresh
              </button>
              <button type="button" className="cp-draft-x" aria-label="Dismiss" onClick={() => setDraftNotice(false)}>
                <X size={13} />
              </button>
            </div>
          )}

          {/* Main card */}
          <div
            className={`cp-card${dragging ? " is-dragging" : ""}`}
            onDragEnter={onDragEnter}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            {dragging && (
              <div className="cp-drop" aria-hidden="true">
                <UploadCloud size={30} />
                <strong>Drop to attach</strong>
                <span>Photos, one video, or audio</span>
              </div>
            )}

            {/* Who + audience */}
            <div className="cp-user-row">
              <ProfileAvatar user={user} size={46} />
              <div className="cp-user-info">
                <h2>{user?.name || user?.full_name || user?.username}</h2>
                <p>@{user?.username}</p>
              </div>
              <div className="cp-visibility-row">
                <span className="cp-visibility-icon"><AudienceIcon size={14} /></span>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="cp-visibility-select"
                  aria-label="Who can see this post"
                >
                  {AUDIENCE.map((a) => (
                    <option key={a.value} value={a.value}>{a.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="cp-audience-hint">{audienceChoice.hint}</p>

            {/* Composer */}
            <div className="cp-composer">
              <textarea
                ref={textareaRef}
                className="cp-textarea"
                placeholder="What's on your mind?"
                value={content}
                onChange={handleTextChange}
                onPaste={handlePaste}
                onKeyDown={handleKeyDown}
                disabled={loading}
                maxLength={MAX_TEXT_LENGTH}
              />
              <div className="cp-composer-rule" />
              <div className={`cp-char-count ${charClass}`}>
                {content.length} / {MAX_TEXT_LENGTH}
              </div>
            </div>

            {/* Recording bar */}
            {recording && (
              <div className="cp-rec-bar" role="status">
                <span className="cp-rec-pulse" aria-hidden="true" />
                <strong>Recording</strong>
                <span className="cp-rec-time">{fmtClock(recordSecs)}</span>
                <span className="cp-rec-wave" aria-hidden="true">
                  {Array.from({ length: 14 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 70}ms` }} />)}
                </span>
                <button type="button" className="cp-rec-stop" onClick={stopRecording}>
                  <Square size={12} fill="currentColor" /> Stop
                </button>
              </div>
            )}

            {/* YouTube — collapsible, and available on every screen size */}
            {youtubeOpen && (
              <div className="cp-yt-section">
                <div className="cp-yt-label">
                  <Youtube size={16} />
                  <span>YouTube video</span>
                  <button
                    type="button"
                    className="cp-yt-close"
                    onClick={() => { handleRemoveYoutube(); setYoutubeOpen(false); }}
                    aria-label="Close the YouTube field"
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className={`cp-yt-input-wrap${youtubePreview ? " has-preview" : ""}${youtubeError ? " has-error" : ""}`}>
                  <Link size={15} />
                  <input
                    ref={ytInputRef}
                    id="youtubeInput"
                    type="text"
                    value={youtubeInput}
                    onChange={handleYoutubeInputChange}
                    placeholder="Paste a YouTube link or embed code…"
                    className="cp-yt-input"
                    disabled={loading}
                  />
                  {youtubeInput && (
                    <button type="button" onClick={handleRemoveYoutube} className="cp-yt-remove" title="Clear">
                      <X size={13} />
                    </button>
                  )}
                </div>
                {youtubeError && (
                  <div className="cp-yt-error">
                    <AlertCircle size={12} /> <span>{youtubeError}</span>
                  </div>
                )}
                {youtubePreview && (
                  <div className="cp-yt-preview">
                    <div className="cp-yt-preview-iframe-wrap">
                      <iframe
                        src={youtubePreview.embedUrl}
                        title="YouTube video preview"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                    <div className="cp-yt-preview-meta">
                      <span>{youtubeType === "iframe" ? "Embed code detected" : "Link detected"}</span>
                      <span>{youtubePreview.videoId}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Attachments */}
            {(images.length > 0 || videos.length > 0) && (
              <div className={`cp-media-grid${images.length === 1 && !videos.length ? " is-single" : ""}`}>
                {images.map((img, i) => (
                  <div key={`${img.name}-${img.lastModified}-${i}`} className="cp-thumb">
                    <img src={imageUrls[i]} alt={`Attachment ${i + 1}`} className="cp-thumb-img" />
                    <button
                      type="button"
                      className="cp-thumb-remove"
                      aria-label={`Remove image ${i + 1}`}
                      onClick={() => setImages(images.filter((_, idx) => idx !== i))}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                {videos.map((vid, i) => (
                  <div key={`${vid.name}-${i}`} className="cp-thumb is-video">
                    <video src={videoUrls[i]} className="cp-thumb-vid" controls playsInline preload="metadata" />
                    <button
                      type="button"
                      className="cp-thumb-remove"
                      aria-label="Remove video"
                      onClick={() => setVideos(videos.filter((_, idx) => idx !== i))}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                {images.length > 0 && (
                  <label htmlFor="images" className="cp-thumb cp-thumb-add" title="Add another image">
                    <Image size={20} />
                    <span>{MAX_IMAGES - images.length} left</span>
                  </label>
                )}
              </div>
            )}

            {audio && (
              <div className="cp-audio-preview">
                <AudioMessage msg={{ media_url: audioUrl }} />
                <button
                  type="button"
                  onClick={() => setAudio(null)}
                  className="cp-audio-remove"
                  title="Remove the voice note"
                  aria-label="Remove the voice note"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            )}

            {/* Toolbar */}
            <div className="cp-footer">
              <div className="cp-tools">
                <label htmlFor="images" className="cp-tool-btn" title="Add photos">
                  <Image size={18} />
                </label>
                <input type="file" id="images" accept="image/*" hidden multiple onChange={handleImageUpload} />

                <label htmlFor="videos" className="cp-tool-btn" title="Add a video">
                  <VideoIcon size={18} />
                </label>
                <input type="file" id="videos" accept="video/*" hidden onChange={handleVideoUpload} />

                <div className="cp-tool-divider" />

                <label htmlFor="audioFile" className="cp-tool-btn" title="Attach an audio file">
                  <Headphones size={18} />
                </label>
                <input type="file" id="audioFile" accept="audio/*" hidden onChange={handleAudioUpload} />

                {!recording ? (
                  <button type="button" onClick={startRecording} className="cp-tool-btn rec-dot" title="Record a voice note">
                    <Mic size={18} />
                  </button>
                ) : (
                  <button type="button" onClick={stopRecording} className="cp-tool-btn recording" title="Stop recording">
                    <Square size={15} fill="currentColor" />
                  </button>
                )}

                <div className="cp-tool-divider" />

                <button
                  type="button"
                  onClick={() => {
                    setYoutubeOpen(true);
                    requestAnimationFrame(() => ytInputRef.current?.focus());
                  }}
                  className={`cp-tool-btn${youtubePreview ? " active" : ""}`}
                  title="Add a YouTube video"
                >
                  <Youtube size={18} />
                </button>
              </div>

              <div className="cp-actions">
                {loading && (
                  <button
                    type="button"
                    onClick={() => { abortControllerRef.current?.abort(); setLoading(false); }}
                    className="cp-cancel-btn"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={busy || !hasSomething || recording}
                  className="cp-publish-btn"
                  title={hasSomething ? "Publish (Ctrl + Enter)" : "Add something to publish"}
                >
                  {toxicityLoading ? (
                    <><span className="cp-publish-dot" /> Checking…</>
                  ) : loading ? (
                    <><span className="cp-publish-dot" /> Publishing…</>
                  ) : (
                    "Publish"
                  )}
                </button>
              </div>
            </div>

            {/* Tone check */}
            {toxicityWarning && (() => {
              const allChips = toxicityWarning.bad_words || [];
              const words = allChips.map((w) => w.word.toLowerCase());
              const parts = content.split(/(\s+)/);
              const pct = Math.round((toxicityWarning.score || 0) * 100);
              const isHigh = toxicityWarning.score > 0.85;
              const scoreColor = isHigh ? "var(--danger)" : "var(--warning)";
              const scoreGrad = isHigh
                ? "linear-gradient(90deg, #f87171, #dc2626)"
                : "linear-gradient(90deg, #fcd34d, #f59e0b)";
              const previewChips = allChips.slice(0, 2);
              const extraCount = allChips.length - previewChips.length;

              return (
                <div className="cp-tox">
                  <div
                    className="cp-tox-header"
                    onClick={() => setToxicityExpanded((v) => !v)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setToxicityExpanded((v) => !v); }}
                    aria-expanded={toxicityExpanded}
                  >
                    <span className="cp-tox-icon"><AlertCircle size={15} /></span>
                    <span className="cp-tox-label">This may read as harsh</span>
                    <span
                      className="cp-tox-score-badge"
                      style={{ color: scoreColor, background: isHigh ? "rgba(220,38,38,0.1)" : "rgba(245,158,11,0.1)", borderColor: isHigh ? "rgba(220,38,38,0.2)" : "rgba(245,158,11,0.2)" }}
                    >
                      {pct}%
                    </span>
                    <div className="cp-tox-chips-row">
                      {previewChips.map((w, i) => <span key={i} className="cp-tox-chip-sm">{w.word}</span>)}
                      {extraCount > 0 && <span className="cp-tox-more-count">+{extraCount} more</span>}
                    </div>
                    <button type="button" className="cp-tox-toggle-btn" tabIndex={-1}>
                      {toxicityExpanded ? "Collapse" : "Review"}
                      <svg className={`cp-tox-chevron${toxicityExpanded ? " open" : ""}`} width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                  </div>

                  <div className={`cp-tox-body${toxicityExpanded ? " open" : ""}`}>
                    <div className="cp-tox-body-inner">
                      <div className="cp-tox-body-content">
                        <div className="cp-tox-bar-row">
                          <span className="cp-tox-bar-eyebrow">Tone</span>
                          <div className="cp-tox-bar-track">
                            <div className="cp-tox-bar-fill" style={{ width: `${pct}%`, background: scoreGrad }} />
                          </div>
                          <span className="cp-tox-bar-label" style={{ color: scoreColor }}>{pct}%</span>
                        </div>

                        {words.length > 0 && (
                          <div className="cp-tox-preview">
                            <div className="cp-tox-preview-eyebrow">Flagged words in your text</div>
                            <p style={{ margin: 0 }}>
                              {parts.map((part, i) => {
                                const clean = part.toLowerCase().replace(/[^a-z]/g, "");
                                const isMatch = words.some((w) => part.toLowerCase() === w || clean === w);
                                return isMatch
                                  ? <mark key={i} className="cp-tox-mark">{part}</mark>
                                  : <span key={i}>{part}</span>;
                              })}
                            </p>
                          </div>
                        )}

                        {allChips.length > 0 && (
                          <div className="cp-tox-all-chips">
                            <span className="cp-tox-chips-label">Flagged:</span>
                            {allChips.map((w, i) => (
                              <span key={i} className="cp-tox-chip-full">
                                {w.word}
                                <span className="cp-tox-chip-weight">×{Number(w.weight).toFixed(1)}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="cp-tox-footer">
                          <p className="cp-tox-hint-text">
                            Edit above, then tap <strong>Publish</strong> again.
                          </p>
                          <button
                            type="button"
                            className="cp-tox-post-anyway"
                            onClick={() => {
                              skipToxicityRef.current = true;
                              setToxicityWarning(null);
                              setToxicityExpanded(false);
                              handleSubmit();
                            }}
                          >
                            Post anyway →
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {uploadProgress > 0 && (
              <div className="cp-progress-wrap">
                <div className="cp-progress-label">
                  <span>{uploadState === "Processing..." ? "Processing…" : "Uploading…"}</span>
                  {uploadState === "Uploading..." && <span>{uploadProgress}%</span>}
                </div>
                <div className="cp-progress-track">
                  <div
                    className={`cp-progress-fill${uploadState === "Processing..." ? " processing" : ""}`}
                    style={{ width: uploadState === "Uploading..." ? `${uploadProgress}%` : "100%" }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {alert && <CustomAlert message={alert.message} type={alert.type} onClose={() => setAlert(null)} />}
    </>
  );
};

export default CreatePost;

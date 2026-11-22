import { useState, useRef, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import axios from "axios";
import { X, Image, Video as VideoIcon, Trash2, Headphones, Youtube, Link, AlertCircle, ArrowLeft, Mic, Square } from "lucide-react";
import CustomAlert from "../component/shared/CustomAlert";
import location from "../utils/location";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import AudioMessage from "../component/shared/AudioMessage";
import { useNavigate } from "react-router-dom";
import "../styles/create-post.css";

/* ─── Scoped styles ─────────────────────────────────────────────────────── */
const CreatePost = () => {
  const { user, token } = useAuth();
  const [content, setContent] = useState("");
  const [images, setImages] = useState([]);
  const [videos, setVideos] = useState([]);
  const navigate = useNavigate();

  const [youtubeInput, setYoutubeInput] = useState("");
  const [youtubeError, setYoutubeError] = useState("");
  const [youtubePreview, setYoutubePreview] = useState(null);
  const [youtubeType, setYoutubeType] = useState(null);
   const [toxicityExpanded, setToxicityExpanded] = useState(false);
const skipToxicityRef = useRef(false);
  const DRAFT_KEY = "createPost_draft";
  const MAX_DRAFT_IMAGE_SIZE = 2 * 1024 * 1024;

  const saveDraft = useCallback((text, imgs, vids, ytPreview, ytInput, ytType) => {
    try {
      const draft = { content: text, youtubeInput: ytInput, youtubePreview: ytPreview, youtubeType: ytType, timestamp: Date.now() };
      if (imgs.length > 0) {
        const smallImages = [];
        for (const file of imgs) {
          if (file.size <= MAX_DRAFT_IMAGE_SIZE) {
            const reader = new FileReader();
            smallImages.push({ name: file.name, size: file.size, type: file.type });
          }
        }
        draft.imageCount = imgs.length;
        draft.hasLargeImages = imgs.length > smallImages.length;
      }
      if (vids.length > 0) draft.videoCount = vids.length;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (e) { console.warn("Failed to save draft:", e); }
  }, []);

  const clearDraft = useCallback(() => {
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) { console.warn("Failed to clear draft:", e); }
  }, []);

  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem(DRAFT_KEY);
      if (savedDraft) {
        const draft = JSON.parse(savedDraft);
        setContent(draft.content || "");
        setYoutubeInput(draft.youtubeInput || "");
        setYoutubePreview(draft.youtubePreview || null);
        setYoutubeType(draft.youtubeType || null);
      }
    } catch (e) { console.warn("Failed to restore draft:", e); }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (content || youtubeInput || youtubePreview) {
        saveDraft(content, images, videos, youtubePreview, youtubeInput, youtubeType);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [content, youtubeInput, youtubePreview, youtubeType, images.length, videos.length, saveDraft]);

  const [visibility, setVisibility] = useState("public");
  const [loading, setLoading] = useState(false);
  const [toxicityLoading, setToxicityLoading] = useState(false);
  const [toxicityWarning, setToxicityWarning] = useState(null);
  const [alert, setAlert] = useState(null);
  const abortControllerRef = useRef(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadState, setUploadState] = useState("");
  const streamRef = useRef(null);

  const [audio, setAudio] = useState(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const textareaRef = useRef(null);

  const extractVideoId = (input) => {
    const urlPatterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
      /youtube\.com\/watch\?.*v=([a-zA-Z0-9_-]{11})/,
    ];
    for (const pattern of urlPatterns) {
      const match = input.match(pattern);
      if (match && match[1]) return match[1];
    }
    return null;
  };

  const validateYoutubeInput = (input) => {
    if (!input.trim()) return { valid: false, videoId: null, type: null };
    const iframeMatch = input.match(/<iframe[^>]*src=["']([^"']*)["'][^>]*>/i);
    if (iframeMatch) {
      const videoId = extractVideoId(iframeMatch[1]);
      if (videoId) return { valid: true, videoId, type: "iframe" };
    }
    const videoId = extractVideoId(input);
    if (videoId) return { valid: true, videoId, type: "url" };
    return { valid: false, videoId: null, type: null };
  };

  const getYoutubeEmbedUrl = (videoId) =>
    `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`;

  const handleYoutubeInputChange = (e) => {
    const value = e.target.value;
    setYoutubeInput(value);
    setYoutubeError("");
    if (!value.trim()) { setYoutubePreview(null); setYoutubeType(null); return; }
    const validation = validateYoutubeInput(value);
    if (validation.valid) {
      setYoutubePreview({ videoId: validation.videoId, embedUrl: getYoutubeEmbedUrl(validation.videoId) });
      setYoutubeType(validation.type);
    } else {
      setYoutubePreview(null); setYoutubeType(null);
      if (value.trim().length > 0) setYoutubeError("Invalid YouTube URL or embed code");
    }
  };

  const handleRemoveYoutube = () => {
    setYoutubeInput(""); setYoutubePreview(null); setYoutubeError(""); setYoutubeType(null);
  };

  const MAX_TEXT_LENGTH = 500;
  const MAX_IMAGES = 4;
  const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
  const MAX_VIDEOS = 1;
  const MAX_VIDEO_SIZE = 15 * 1024 * 1024;
  const MAX_VIDEO_DURATION = 1040;

  const showAlert = (message, type = "info") => setAlert({ message, type });
  
  // Words too common to flag — even if the model weights them
const IGNORE_WORDS = new Set([
  "you","are","is","he","she","they","we","i","it","a","an","the",
  "this","that","was","be","been","being","do","does","did","have",
  "has","had","will","would","could","should","may","might","shall",
  "your","my","our","his","her","its","their","guys","people","person",
  "one","all","some","any","here","there","where","what","who","how",
  "not","no","yes","just","so","very","really","like","get","go",
  "come","know","think","want","make","see","look","use","good","well"
]);

const filterBadWords = (bad_words = []) =>
  bad_words.filter(
    (w) =>
      w.weight >= 3.5 &&
      !IGNORE_WORDS.has(w.word.toLowerCase()) &&
      !w.word.includes(" ") === false ? true : w.weight >= 5
  );

const checkToxicity = async (text) => {
  if (!text || text.trim().length < 3) return { clean: true };
  try {
    setToxicityLoading(true);

    const controller = new AbortController();
    // Give the server 8 seconds — if it's cold-starting it will miss this
    // and we just let the post through silently
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const res = await axios.post(
      "https://detoxify-7my5.onrender.com/process/",
      { text: text.trim() },
      { signal: controller.signal }
    );

    clearTimeout(timeoutId);

    const { toxicity, score, bad_words } = res.data;
    const filtered = filterBadWords(bad_words);
    if (toxicity) return { clean: false, score, bad_words: filtered };
    return { clean: true };

  } catch (err) {
    // Timeout (AbortError), CORS failure, or network error → let post through
    if (axios.isCancel(err) || err.name === "AbortError" || err.code === "ERR_CANCELED") {
      console.warn("Toxicity check timed out — posting anyway.");
    } else {
      console.warn("Toxicity check failed, proceeding:", err);
    }
    return { clean: true };
  } finally {
    setToxicityLoading(false);
  }
};

  const autoResizeTextarea = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    const maxHeight = window.innerHeight * 0.49;
    const newHeight = Math.min(textarea.scrollHeight, maxHeight);
    textarea.style.height = `${newHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
  };

  useEffect(() => { autoResizeTextarea(); }, [content]);

  const handleTextChange = (e) => {
    setToxicityWarning(null);
    let value = e.target.value.replace(/\n{2,}/g, "\n").trimStart().replace(/\n+$/g, "");
    if (value.length > MAX_TEXT_LENGTH) return showAlert(`Text cannot exceed ${MAX_TEXT_LENGTH} characters.`, "warning");
    setContent(value);
    autoResizeTextarea();
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain").replace(/\n{2,}/g, "\n").trim();
    setContent((prev) => {
      const cleaned = `${prev}\n${text}`.replace(/\n{2,}/g, "\n").trimStart();
      return cleaned.slice(0, MAX_TEXT_LENGTH);
    });
  };

  const handleImageUpload = (e) => {
    if (videos.length > 0) return showAlert("You cannot upload images while a video is selected. Delete the video first.", "warning");
    if (youtubePreview) return showAlert("You cannot upload images while a YouTube video is selected. Remove the YouTube video first.", "warning");
    const files = Array.from(e.target.files);
    if (images.length + files.length > MAX_IMAGES) return showAlert(`You can only upload up to ${MAX_IMAGES} images.`, "warning");
    for (const file of files) if (file.size > MAX_IMAGE_SIZE) return showAlert(`Image ${file.name} exceeds 15MB.`, "warning");
    setImages([...images, ...files]);
  };

  const handleVideoUpload = (e) => {
    if (images.length > 0) return showAlert("You cannot upload a video while images are selected. Delete the images first.", "warning");
    if (youtubePreview) return showAlert("You cannot upload a video while a YouTube video is selected. Remove the YouTube video first.", "warning");
    const files = Array.from(e.target.files);
    if (videos.length + files.length > MAX_VIDEOS) return showAlert("Only 1 video allowed. Delete the existing one using the cancel button.", "warning");
    files.forEach((file) => {
      if (file.size > MAX_VIDEO_SIZE) return showAlert(`Video ${file.name} exceeds 15MB.`, "warning");
      const video = document.createElement("video");
      video.preload = "metadata";
      video.src = URL.createObjectURL(file);
      video.onloadedmetadata = () => {
        window.URL.revokeObjectURL(video.src);
        if (video.duration > MAX_VIDEO_DURATION) showAlert(`Video ${file.name} exceeds ${MAX_VIDEO_DURATION} seconds.`, "warning");
        else setVideos((prev) => [...prev, file]);
      };
    });
  };

  const handleSubmit = async () => {
      if (!content && images.length === 0 && videos.length === 0 && !audio && !youtubePreview)
    return showAlert("Please add content, images, videos, audio, or a YouTube video", "warning");

 if (content && content.trim().length > 2 && !skipToxicityRef.current) {
  const result = await checkToxicity(content);
  if (!result.clean) {
    setToxicityWarning({ score: result.score, bad_words: result.bad_words });
    return;
  }
}
skipToxicityRef.current = false;
  setToxicityWarning(null);
  setLoading(true);
    abortControllerRef.current = new AbortController();
    const isDev = import.meta.env.MODE === "development";
    try {
      if (isDev) console.group("📌 Creating Post");
      const formData = new FormData();
      formData.append("content", content);
      formData.append("visibility", visibility);
      if (user?.locationCoords) {
        const { coordinates } = user.locationCoords;
        formData.append("location", JSON.stringify({ coords: { type: "Point", coordinates }, city: user.currentCity, country: user.country }));
      }
      images.forEach((file) => formData.append("media", file));
      videos.forEach((file) => formData.append("media", file));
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
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percent = Math.round((progressEvent.loaded / progressEvent.total) * 100);
            setUploadProgress(percent);
            setUploadState(percent < 100 ? "Uploading..." : "Processing...");
          }
        },
      });
      if (isDev) console.groupEnd();
      if (res.status >= 200 && res.status < 300) {
        showAlert("✅ Post published successfully!", "success");
        clearDraft();
        setContent(""); setImages([]); setVideos([]); setVisibility("public");
        setYoutubeInput(""); setYoutubePreview(null); setYoutubeError(""); setYoutubeType(null);
        sessionStorage.setItem('just_posted', JSON.stringify({
            post: res.data.post,
            timestamp: Date.now()
          }));
          console.log("returned post data", res.data.post);
        setTimeout(() => navigate("/"), 3000);
        setUploadProgress(0); setUploadState("");
      } else {
        showAlert(res.data.message || "Something went wrong.", "error");
      }
    } catch (err) {
      setUploadProgress(0); setUploadState("");
      if (axios.isCancel(err)) showAlert("❌ Post cancelled.", "warning");
      else showAlert("Server error. Try again later.", "error");
    } finally { setLoading(false); }
  };

  const cleanupRecording = () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
  };

  const startRecording = async () => {
    if (images.length > 0 || videos.length > 0) return showAlert("You cannot record audio while images or videos are selected. Delete them first.", "warning");
    else if (youtubePreview) return showAlert("You cannot record audio while a YouTube video is selected. Remove it first.", "warning");
    else if (audio) return showAlert("Audio already selected. Remove it first to record new audio.", "warning");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => audioChunksRef.current.push(e.data);
      mediaRecorder.onstop = () => {
        cleanupRecording();
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const file = new File([blob], `recording_${Date.now()}.webm`, { type: "audio/webm" });
        setAudio(file);
      };
      mediaRecorder.start();
      setRecording(true);
    } catch (err) { showAlert("Unable to access microphone.", "error"); }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleAudioUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (youtubePreview) return showAlert("You cannot upload audio while a YouTube video is selected. Remove it first.", "warning");
    if (file.size > 10 * 1024 * 1024) return showAlert("Audio file exceeds 10MB.", "warning");
    setAudio(file);
  };

  /* Char count coloring */
  const charPct = content.length / MAX_TEXT_LENGTH;
  const charClass = charPct >= 1 ? "at-limit" : charPct >= 0.85 ? "near-limit" : "";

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
              <p className="cp-head-sub">Share a thought, a verse or a moment with your community.</p>
            </div>
          </div>

          {/* Main card */}
          <div className="cp-card">

            {/* User row */}
            <div className="cp-user-row">
              <ProfileAvatar
                user={{ name: user?.name || "User", profilePicUrl: user?.profilePicUrl, profilePicBackground: user?.profilePicBackground }}
                size={48}
              />
              <div className="cp-user-info">
                <h2>{user?.name || user?.full_name || user?.username}</h2>
                <p>@{user?.username}</p>
              </div>
                <div className="cp-visibility-row">
                  <span className="cp-visibility-label">Audience</span>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value)}
                    className="cp-visibility-select"
                    aria-label="Who can see this post"
                  >
                    <option value="public">Public</option>
                    <option value="friends">Friends</option>
                    <option value="private">Only me</option>
                    <option value="unlisted">Unlisted</option>
                  </select>
                </div>
            </div>

            {/* Composer */}
            <div className="cp-composer">
              <textarea
                ref={textareaRef}
                className="cp-textarea"
                placeholder="What's on your mind?"
                value={content}
                onChange={handleTextChange}
                onPaste={handlePaste}
                disabled={loading}
              />
              <div className="cp-composer-rule" />
              <div className={`cp-char-count ${charClass}`}>
                {content.length} / {MAX_TEXT_LENGTH}
              </div>
            </div>

            {/* YouTube section — desktop only */}
            {!isMobile && (
              <div className="cp-yt-section">
                <div className="cp-yt-label">
                  <Youtube size={16} />
                  <span>Add YouTube Video</span>
                </div>
                <div className={`cp-yt-input-wrap${youtubePreview ? " has-preview" : ""}${youtubeError ? " has-error" : ""}`}>
                  <Link size={15} />
                  <input
                    id="youtubeInput"
                    type="text"
                    value={youtubeInput}
                    onChange={handleYoutubeInputChange}
                    placeholder="Paste YouTube URL or embed code…"
                    className="cp-yt-input"
                    disabled={loading}
                  />
                  {youtubePreview && (
                    <button onClick={handleRemoveYoutube} className="cp-yt-remove" title="Remove YouTube video">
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
                        frameBorder="0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                    <div className="cp-yt-preview-meta">
                      <span>{youtubeType === "iframe" ? "Embed code detected" : "URL detected"}</span>
                      <span>ID: {youtubePreview.videoId}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Media thumbnails */}
            {(images.length > 0 || videos.length > 0) && (
              <div className="cp-media-grid">
                {images.map((img, i) => (
                  <div key={i} className="cp-thumb">
                    <img src={URL.createObjectURL(img)} alt="Upload" className="cp-thumb-img" />
                    <button className="cp-thumb-remove" onClick={() => setImages(images.filter((_, idx) => idx !== i))}>
                      <X size={12} />
                    </button>
                  </div>
                ))}
                {videos.map((vid, i) => (
                  <div key={i} className="cp-thumb">
                    <video src={URL.createObjectURL(vid)} className="cp-thumb-vid" controls />
                    <button className="cp-thumb-remove" onClick={() => setVideos(videos.filter((_, idx) => idx !== i))}>
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Audio preview */}
            {audio && (
              <div className="cp-audio-preview">
                <AudioMessage msg={{ media_url: URL.createObjectURL(audio) }} />
                <button onClick={() => setAudio(null)} className="cp-audio-remove" title="Remove audio">
                  <Trash2 size={15} />
                </button>
              </div>
            )}

            {/* Footer toolbar */}
            <div className="cp-footer">
              <div className="cp-tools">
                {/* Audio upload */}
                <label htmlFor="audioFile" className="cp-tool-btn" title={audio ? "Audio selected" : "Upload audio file"}>
                  <Headphones size={18} />
                </label>
                <input type="file" id="audioFile" accept="audio/*" hidden onChange={handleAudioUpload} />

                {/* Record / Stop */}
                {!recording ? (
                  <button onClick={startRecording} className="cp-tool-btn rec-dot" title="Start recording">
                    <Mic size={18} />
                  </button>
                ) : (
                  <button onClick={stopRecording} className="cp-tool-btn recording" title="Stop recording">
                    <Square size={15} fill="currentColor" />
                  </button>
                )}

                <div className="cp-tool-divider" />

                {/* Images */}
                <label htmlFor="images" className="cp-tool-btn" title="Upload images">
                  <Image size={18} />
                </label>
                <input type="file" id="images" accept="image/*" hidden multiple onChange={handleImageUpload} />

                {/* Videos */}
                <label htmlFor="videos" className="cp-tool-btn" title="Upload video">
                  <VideoIcon size={18} />
                </label>
                <input type="file" id="videos" accept="video/*" hidden multiple onChange={handleVideoUpload} />

                {/* YouTube focus — desktop only */}
                {!isMobile && (
                  <button
                    onClick={() => { const el = document.getElementById("youtubeInput"); if (el) el.focus(); }}
                    className={`cp-tool-btn${youtubePreview ? " active" : ""}`}
                    title="Add YouTube video"
                  >
                    <Youtube size={18} />
                  </button>
                )}
              </div>

              {/* Action buttons */}
              <div className="cp-actions">
                {loading && (
                  <button
                    onClick={() => { if (abortControllerRef.current) abortControllerRef.current.abort(); setLoading(false); }}
                    className="cp-cancel-btn"
                  >
                    Cancel
                  </button>
                )}
                {!recording && (
  <button
    onClick={handleSubmit}
    disabled={loading || toxicityLoading}
    className="cp-publish-btn"
  >
    {toxicityLoading ? (
      <><span className="cp-publish-dot" /> Checking…</>
    ) : loading ? (
      <><span className="cp-publish-dot" /> Publishing…</>
    ) : (
      <>Publish</>
    )}
  </button>
)}
              </div>
            </div>

{/* ── Toxicity inline banner ───────────────────────── */}
{toxicityWarning && (() => {
  const words = toxicityWarning.bad_words?.map((w) => w.word.toLowerCase()) || [];
  const parts = content.split(/(\s+)/);
  const pct = Math.round(toxicityWarning.score * 100);
  const isHigh = toxicityWarning.score > 0.85;
  const scoreColor = isHigh ? "var(--danger)" : "var(--warning)";
  const scoreBg    = isHigh ? "rgba(220,38,38,0.1)" : "rgba(245,158,11,0.1)";
  const scoreBorder= isHigh ? "rgba(220,38,38,0.2)" : "rgba(245,158,11,0.2)";
  const scoreGrad  = isHigh
    ? "linear-gradient(90deg, #f87171, #dc2626)"
    : "linear-gradient(90deg, #fcd34d, #f59e0b)";

  const allChips    = toxicityWarning.bad_words || [];
  const previewChips = allChips.slice(0, 2);
  const extraCount   = allChips.length - previewChips.length;

  return (
    <div className="cp-tox">

      {/* ── Collapsed header — always visible ── */}
      <div
        className="cp-tox-header"
        onClick={() => setToxicityExpanded((v) => !v)}
        role="button"
        aria-expanded={toxicityExpanded}
      >
        <span className="cp-tox-icon">⚠️</span>
        <span className="cp-tox-label">Flagged</span>
        <span className="cp-tox-dot" />

        {/* Score badge */}
        <span
          className="cp-tox-score-badge"
          style={{ color: scoreColor, background: scoreBg, borderColor: scoreBorder }}
        >
          {pct}%
        </span>

        {/* Inline word chips preview */}
        <div className="cp-tox-chips-row">
          {previewChips.map((w, i) => (
            <span key={i} className="cp-tox-chip-sm">{w.word}</span>
          ))}
          {extraCount > 0 && (
            <span className="cp-tox-more-count">+{extraCount} more</span>
          )}
        </div>

        {/* Toggle */}
        <button className="cp-tox-toggle-btn" tabIndex={-1}>
          {toxicityExpanded ? "Collapse" : "Review"}
          <svg
            className={`cp-tox-chevron${toxicityExpanded ? " open" : ""}`}
            width="11" height="11" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>

      {/* ── Expandable body ── */}
      <div className={`cp-tox-body${toxicityExpanded ? " open" : ""}`}>
        <div className="cp-tox-body-inner">
          <div className="cp-tox-body-content">

            {/* Score bar */}
            <div className="cp-tox-bar-row">
              <span style={{ fontSize: 10.5, fontWeight: 600, color: "var(--pro-muted)", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                Tone
              </span>
              <div className="cp-tox-bar-track">
                <div className="cp-tox-bar-fill" style={{ width: `${pct}%`, background: scoreGrad }} />
              </div>
              <span className="cp-tox-bar-label" style={{ color: scoreColor }}>
                {pct}%
              </span>
            </div>

            {/* Text preview with highlights */}
            {words.length > 0 && (
              <div className="cp-tox-preview">
                <div className="cp-tox-preview-eyebrow">Flagged words in your text</div>
                <p style={{ margin: 0 }}>
                  {parts.map((part, i) => {
                    const clean = part.toLowerCase().replace(/[^a-z]/g, "");
                    const isMatch = words.some((w) =>
                      part.toLowerCase() === w || clean === w
                    );
                    return isMatch ? (
                      <mark key={i} style={{
                        background: "rgba(220,38,38,0.12)",
                        color: "var(--danger)",
                        fontWeight: 700,
                        borderRadius: 3,
                        padding: "1px 2px",
                        border: "1px solid rgba(220,38,38,0.2)",
                        textDecoration: "underline",
                        textDecorationStyle: "wavy",
                        textDecorationColor: "rgba(220,38,38,0.35)",
                      }}>
                        {part}
                      </mark>
                    ) : (
                      <span key={i}>{part}</span>
                    );
                  })}
                </p>
              </div>
            )}

            {/* All flagged chips */}
            {allChips.length > 0 && (
              <div className="cp-tox-all-chips">
                <span style={{ fontSize: 10.5, color: "var(--pro-muted)", fontWeight: 600 }}>
                  Flagged:
                </span>
                {allChips.map((w, i) => (
                  <span key={i} className="cp-tox-chip-full">
                    {w.word}
                    <span className="cp-tox-chip-weight">×{w.weight.toFixed(1)}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Footer */}
            <div className="cp-tox-footer">
              <p className="cp-tox-hint-text">
                Edit above, then tap{" "}
                <strong style={{ color: "var(--pro-accent-text)" }}>Publish</strong> again.
              </p>
              <button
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

{/* Upload progress */}
{uploadProgress > 0 && (
              <div className="cp-progress-wrap">
                <div className="cp-progress-label">
                  <span>
                    {uploadState === "Processing..." ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span className="cp-spin">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
                            <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                          </svg>
                        </span>
                        Processing…
                      </span>
                    ) : uploadState}
                  </span>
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

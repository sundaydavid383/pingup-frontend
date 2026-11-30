import { useState, useRef, useCallback, useEffect } from "react";
import axiosBase from "../utils/axiosBase";
import toast from "react-hot-toast";
import { soundsEnabled } from "../utils/sounds";
import { attachmentKind } from "../utils/chatFormat";

const MAX_AUTO_RETRIES = 3;

const newTempId = () =>
  `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/**
 * Sending, retrying and the offline outbox.
 *
 * Carried over from ChatBox with these corrections:
 *  • retry re-sent media by re-fetching the local blob URL, which is gone
 *    after a reload — the retry then silently produced an empty file. A
 *    message whose attachment can no longer be read is now reported as
 *    un-retryable instead of sending nothing;
 *  • retries used multipart even for plain text;
 *  • upload progress was never surfaced;
 *  • the send sound played before the request resolved.
 */
export default function useMessageSender({
  chatId,
  toUserId,
  myId,
  socket,
  connected,
  onlineUsers,
  thread, // from useChatThread
  onSent,
}) {
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const inFlightRef = useRef(new Set());
  const sendSoundRef = useRef(null);

  // Created lazily so a chat that is only read never allocates it.
  const playSent = useCallback(() => {
    if (!soundsEnabled()) return;
    if (!sendSoundRef.current) sendSoundRef.current = new Audio("/sounds/send.mp3");
    sendSoundRef.current.currentTime = 0;
    sendSoundRef.current.play().catch(() => {});
  }, []);

  const post = useCallback(
    async ({ text, file, tempId, replyToId, meeting, onProgress }) => {
      const base = {
        chatId: chatId || "",
        from_user_id: myId,
        to_user_id: toUserId,
        text: text || "",
        tempId,
        replyTo: replyToId || null,
      };

      // Plain text does not pay the multipart-parsing cost.
      if (!file) {
        const body = meeting ? { ...base, meeting: JSON.stringify(meeting) } : base;
        const { data } = await axiosBase.post("/api/chat/message", body, {
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          withCredentials: true,
        });
        return data.message;
      }

      const form = new FormData();
      Object.entries(base).forEach(([k, v]) => form.append(k, v ?? ""));
      form.append("media", file, file.name || `upload_${Date.now()}`);

      const { data } = await axiosBase.post("/api/chat/message", form, {
        headers: { Accept: "application/json" },
        withCredentials: true,
        onUploadProgress: (e) => {
          if (!e.total) return;
          onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100)));
        },
      });
      return data.message;
    },
    [chatId, myId, toUserId]
  );

  /* ── Send ──────────────────────────────────────────────────────────── */
  const send = useCallback(
    async ({ text = "", file = null, replyTo = null, meeting = null, audioBlob = null } = {}) => {
      const body = text.trim();
      const upload = file || audioBlob;
      if (!body && !upload && !meeting) return false;
      if (!chatId || !toUserId || !myId) {
        toast.error("This conversation isn't ready yet. Please try again.");
        return false;
      }

      const tempId = newTempId();
      const kind = upload ? attachmentKind(upload) : null;
      const messageType = meeting
        ? "meeting"
        : kind || "text";

      // Optimistic row. A local object URL lets the attachment render
      // immediately; it is replaced by the server's URL on success.
      const localUrl = upload ? URL.createObjectURL(upload) : "";
      const optimistic = {
        _id: tempId,
        chatId,
        from_user_id: myId,
        to_user_id: toUserId,
        text: body,
        message_type: messageType,
        media_url: localUrl,
        media_meta: upload
          ? { name: upload.name || "", size: upload.size || 0, mime: upload.type || "" }
          : undefined,
        meeting: meeting || undefined,
        replyTo: replyTo
          ? {
              _id: replyTo._id,
              text: replyTo.text,
              from_user_id: replyTo.from_user_id,
              message_type: replyTo.message_type,
            }
          : null,
        createdAt: new Date().toISOString(),
        status: "sending",
        sending: true,
        reactions: [],
      };

      thread.upsertMessage(optimistic);
      thread.outbox.put(optimistic);
      setSending(true);
      if (upload) setUploadProgress(0);

      try {
        const serverMessage = await post({
          text: body,
          file: upload,
          tempId,
          replyToId: replyTo?._id,
          meeting,
          onProgress: setUploadProgress,
        });

        thread.applyMessages((prev) =>
          prev.map((m) =>
            String(m._id) === tempId
              ? {
                  ...serverMessage,
                  // The server marks "delivered" when the recipient has a
                  // live socket; trust it over a local presence guess.
                  status: serverMessage.status || "sent",
                  sending: false,
                  failed: false,
                }
              : m
          )
        );
        thread.outbox.drop(tempId);
        if (localUrl) URL.revokeObjectURL(localUrl);
        playSent();
        onSent?.(serverMessage);
        return true;
      } catch (err) {
        console.error("Failed to send message:", err);
        const status = err?.response?.status;
        const failed = {
          ...optimistic,
          status: "failed",
          sending: false,
          failed: true,
          // A rejection (blocked, privacy, not a member) will never succeed
          // on retry, so do not auto-retry it and say why.
          permanent: status === 403 || status === 400,
          error: err?.response?.data?.error || null,
          retryCount: 0,
        };
        thread.applyMessages((prev) =>
          prev.map((m) => (String(m._id) === tempId ? failed : m))
        );
        thread.outbox.put(failed);
        if (failed.permanent && failed.error) toast.error(failed.error);
        return false;
      } finally {
        setSending(false);
        setUploadProgress(null);
      }
    },
    [chatId, toUserId, myId, post, thread, playSent, onSent]
  );

  /* ── Retry ─────────────────────────────────────────────────────────── */
  const retry = useCallback(
    async (failedMessage) => {
      if (!failedMessage?._id) return;
      const oldId = String(failedMessage._id);
      if (inFlightRef.current.has(oldId)) return;

      if (failedMessage.permanent) {
        toast.error(failedMessage.error || "This message can't be sent.");
        return;
      }

      inFlightRef.current.add(oldId);
      const nextId = newTempId();
      const retryCount = (failedMessage.retryCount || 0) + 1;

      // ✅ Media retry: the optimistic row's blob URL does not survive a
      // reload, so re-reading it would upload nothing. Detect that and tell
      // the user, rather than sending an empty file.
      let file = null;
      const needsMedia = ["image", "audio", "video", "file"].includes(
        failedMessage.message_type
      );
      if (needsMedia) {
        try {
          const res = await fetch(failedMessage.media_url);
          if (!res.ok) throw new Error("blob gone");
          const blob = await res.blob();
          if (!blob.size) throw new Error("blob empty");
          file = new File([blob], failedMessage.media_meta?.name || `upload_${Date.now()}`, {
            type: blob.type || failedMessage.media_meta?.mime || "application/octet-stream",
          });
        } catch {
          inFlightRef.current.delete(oldId);
          toast.error("That attachment is no longer available — please pick it again.");
          return;
        }
      }

      thread.applyMessages((prev) =>
        prev.map((m) =>
          String(m._id) === oldId
            ? { ...m, _id: nextId, status: "sending", sending: true, failed: false, retryCount }
            : m
        )
      );
      thread.outbox.replace(oldId, {
        ...failedMessage,
        _id: nextId,
        status: "sending",
        failed: false,
        retryCount,
      });

      try {
        const serverMessage = await post({
          text: failedMessage.text || "",
          file,
          tempId: nextId,
          // Use the message's own original reply, not whatever is in the
          // composer now.
          replyToId: failedMessage.replyTo?._id,
          meeting: failedMessage.meeting,
        });
        thread.applyMessages((prev) =>
          prev.map((m) =>
            String(m._id) === nextId
              ? { ...serverMessage, status: serverMessage.status || "sent", sending: false, failed: false }
              : m
          )
        );
        thread.outbox.drop(nextId);
        playSent();
      } catch (err) {
        console.error("Retry failed:", err);
        const status = err?.response?.status;
        const stillFailed = {
          ...failedMessage,
          _id: nextId,
          status: "failed",
          sending: false,
          failed: true,
          retryCount,
          permanent: status === 403 || status === 400,
          error: err?.response?.data?.error || null,
          exhausted: retryCount >= MAX_AUTO_RETRIES,
        };
        thread.applyMessages((prev) =>
          prev.map((m) => (String(m._id) === nextId ? stillFailed : m))
        );
        thread.outbox.replace(nextId, stillFailed);
      } finally {
        inFlightRef.current.delete(oldId);
        inFlightRef.current.delete(nextId);
      }
    },
    [post, thread, playSent]
  );

  /* ── Flush the outbox on reconnect ─────────────────────────────────── */
  useEffect(() => {
    if (!toUserId || !connected) return undefined;

    const flush = () => {
      thread.outbox
        .read()
        .filter(
          (m) =>
            m.status === "failed" &&
            !m.permanent &&
            (m.retryCount || 0) < MAX_AUTO_RETRIES
        )
        .forEach((m) => retry(m));
    };

    flush();
    window.addEventListener("socketReconnected", flush);
    return () => window.removeEventListener("socketReconnected", flush);
  }, [toUserId, connected, retry, thread.outbox]);

  /** Drop a failed message instead of retrying it. */
  const discard = useCallback(
    (message) => {
      thread.removeMessage(message._id);
      thread.outbox.drop(message._id);
    },
    [thread]
  );

  return { send, retry, discard, sending, uploadProgress };
}

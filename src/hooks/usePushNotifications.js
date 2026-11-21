import { useState, useEffect, useCallback } from "react";
import {
  isPushSupported,
  getPermission,
  getSubscription,
  enablePush,
  disablePush,
} from "../utils/push";

/** Live view of this device's push state + actions. */
export function usePushNotifications() {
  const isSupported = isPushSupported();
  const [permission, setPermission] = useState(getPermission());
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [endpoint, setEndpoint] = useState(null);

  const refresh = useCallback(async () => {
    setPermission(getPermission());
    const sub = await getSubscription();
    setIsSubscribed(!!sub);
    setEndpoint(sub?.endpoint || null);
  }, []);

  useEffect(() => {
    if (!isSupported) return;
    refresh();
    // Re-check when the user changes the permission in the browser UI.
    let status;
    navigator.permissions
      ?.query({ name: "notifications" })
      .then((s) => {
        status = s;
        s.onchange = refresh;
      })
      .catch(() => {});
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (status) status.onchange = null;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isSupported, refresh]);

  const requestPermissionAndSubscribe = useCallback(async () => {
    const res = await enablePush();
    await refresh();
    return { success: res.ok, reason: res.reason };
  }, [refresh]);

  const unsubscribe = useCallback(async () => {
    await disablePush();
    await refresh();
  }, [refresh]);

  return { isSupported, permission, isSubscribed, endpoint, refresh, requestPermissionAndSubscribe, unsubscribe };
}

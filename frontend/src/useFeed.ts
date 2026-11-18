import { useEffect, useState } from "react";

export function useFeed<T>(url: string, autoRefresh = false) {
  const [result, setResult] = useState<{
    url: string;
    data: T | null;
    error: boolean;
  } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data: T = await r.json();
        if (!abort.signal.aborted) setResult({ url, data, error: false });
      })
      .catch(() => {
        if (!abort.signal.aborted) setResult({ url, data: null, error: true });
      });
    const timer = autoRefresh ? window.setInterval(() => {
      if (document.visibilityState === "visible") setTries((n) => n + 1);
    }, 180_000) : undefined;
    return () => {
      abort.abort();
      window.clearInterval(timer);
    };
  }, [url, tries, autoRefresh]);
  return {
    data: result?.url === url ? result.data : null,
    error: result?.url === url && result.error,
    retry: () => {
      setResult(null);
      setTries((t) => t + 1);
    },
  };
}

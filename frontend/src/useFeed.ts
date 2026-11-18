import { useEffect, useState } from "react";

export function useFeed<T>(url: string) {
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
    return () => abort.abort();
  }, [url, tries]);
  return {
    data: result?.url === url ? result.data : null,
    error: result?.url === url && result.error,
    retry: () => {
      setResult(null);
      setTries((t) => t + 1);
    },
  };
}

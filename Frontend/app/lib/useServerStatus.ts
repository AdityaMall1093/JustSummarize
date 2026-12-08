import { useEffect, useState } from "react";
import { checkHealth } from "./api";

/** true = connected, false = offline, null = still checking. */
export function useServerStatus(): boolean | null {
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const tick = async () => {
      const ok = await checkHealth();
      if (cancelled) return;
      setOnline(ok);
      timer = setTimeout(tick, ok ? 20000 : 4000); // check again sooner while offline
    };

    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return online;
}

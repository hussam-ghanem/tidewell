export interface TrailingDebouncer<T> {
  schedule: (value: T) => void;
  flush: () => void;
  cancel: () => void;
  hasPending: () => boolean;
}

export function createTrailingDebouncer<T>(
  delayMs: number,
  onFlush: (value: T) => void
): TrailingDebouncer<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let hasQueued = false;
  let latestValue!: T;

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (!hasQueued) return;
    hasQueued = false;
    onFlush(latestValue);
  };

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    hasQueued = false;
  };

  const schedule = (value: T) => {
    latestValue = value;
    hasQueued = true;
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(flush, delayMs);
  };

  return {
    schedule,
    flush,
    cancel,
    hasPending: () => hasQueued,
  };
}

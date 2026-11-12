import { useEffect, useState } from 'react';

/** `value`, but only once it has stopped changing for `delay` ms — for search boxes that query the API. */
export function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

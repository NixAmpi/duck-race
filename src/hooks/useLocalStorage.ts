import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

/**
 * State saved to localStorage. `parse` validates whatever was stored (undefined
 * when missing or unreadable) and returns a usable value.
 */
export function useLocalStorage<T>(key: string, parse: (raw: unknown) => T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    let raw: unknown;
    try {
      const text = localStorage.getItem(key);
      raw = text === null ? undefined : JSON.parse(text);
    } catch {
      raw = undefined;
    }
    return parse(raw);
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage is full or blocked (private mode): the app still works, unsaved.
    }
  }, [key, value]);

  return [value, setValue];
}

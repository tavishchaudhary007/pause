const memoryMap = new Map<string, string>();

function getWebLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage may be disabled in strict privacy contexts.
  }
  return null;
}

export function kvGetString(key: string): string | undefined {
  const ls = getWebLocalStorage();
  if (ls) {
    try {
      const val = ls.getItem(key);
      return val === null ? undefined : val;
    } catch {
      return memoryMap.get(key);
    }
  }
  return memoryMap.get(key);
}

export function kvSetString(key: string, value: string): void {
  const ls = getWebLocalStorage();
  if (ls) {
    try {
      ls.setItem(key, value);
      return;
    } catch {
      // Fall back to in-memory map if quota exceeded.
    }
  }
  memoryMap.set(key, value);
}

export function kvRemove(key: string): void {
  const ls = getWebLocalStorage();
  if (ls) {
    try {
      ls.removeItem(key);
    } catch {}
  }
  memoryMap.delete(key);
}

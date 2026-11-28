import { createMMKV, type MMKV } from 'react-native-mmkv';

const memoryMap = new Map<string, string>();
let mmkvInstance: MMKV | null = null;

function getStorage(): MMKV | null {
  if (mmkvInstance) return mmkvInstance;
  try {
    mmkvInstance = createMMKV({ id: 'pause-guardian-storage' });
    return mmkvInstance;
  } catch {
    return null;
  }
}

export function kvGetString(key: string): string | undefined {
  const store = getStorage();
  return store ? store.getString(key) : memoryMap.get(key);
}

export function kvSetString(key: string, value: string): void {
  const store = getStorage();
  if (store) {
    store.set(key, value);
  } else {
    memoryMap.set(key, value);
  }
}

export function kvRemove(key: string): void {
  const store = getStorage();
  if (store) {
    store.remove(key);
  } else {
    memoryMap.delete(key);
  }
}

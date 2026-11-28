import { Platform } from 'react-native';

export const WEB_ROUTE_EVENT = 'pause:web-route';

export function getCurrentWebPath(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return '/';
  return window.location.pathname || '/';
}

export function navigateWebPath(path: string): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (window.location.pathname + window.location.search === path) return;
  try {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new CustomEvent(WEB_ROUTE_EVENT));
  } catch {
    window.location.href = path;
  }
}

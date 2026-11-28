import type { AppScreen, UiMode } from '../types/pause';

const MAX_NAV_STACK = 20;

export function pushNavScreen(
  stack: readonly AppScreen[],
  fromScreen: AppScreen,
  toScreen: AppScreen
): AppScreen[] {
  if (fromScreen === toScreen) {
    return [...stack];
  }
  if (toScreen === 'home') {
    return [];
  }
  const next = stack[stack.length - 1] === fromScreen ? [...stack] : [...stack, fromScreen];
  if (next.length > MAX_NAV_STACK) {
    return next.slice(next.length - MAX_NAV_STACK);
  }
  return next;
}

export function resolveParentFallbackScreen(
  current: AppScreen,
  uiMode: UiMode
): AppScreen | null {
  switch (current) {
    case 'report':
      return 'after_call';
    case 'after_call':
      return uiMode === 'standard' ? 'history' : 'home';
    case 'mic_test':
      return 'settings';
    case 'home':
      return null;
    case 'history':
    case 'sms_check':
    case 'settings':
    case 'family_mode':
    case 'live_call':
    case 'live_voice':
    case 'web_call':
    default:
      return 'home';
  }
}

export function popBackScreen(
  stack: readonly AppScreen[],
  current: AppScreen,
  opts: { hasLiveSession: boolean; uiMode: UiMode }
): { handled: boolean; target: AppScreen | null; nextStack: AppScreen[] } {
  const nextStack = [...stack];

  while (nextStack.length > 0) {
    const candidate = nextStack.pop()!;
    if (candidate === current) continue;
    if (candidate === 'live_call' && !opts.hasLiveSession) continue;
    return {
      handled: true,
      target: candidate,
      nextStack: candidate === 'home' ? [] : nextStack,
    };
  }

  const fallback = resolveParentFallbackScreen(current, opts.uiMode);
  if (fallback) {
    return {
      handled: true,
      target: fallback,
      nextStack: [],
    };
  }

  return {
    handled: false,
    target: null,
    nextStack: [],
  };
}

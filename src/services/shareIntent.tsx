import React from 'react';

export function ShareIntentProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function useShareIntent(_options?: { resetOnBackground?: boolean }): {
  hasShareIntent: boolean;
  shareIntent: { text?: string | null } | null;
  resetShareIntent: () => void;
} {
  return {
    hasShareIntent: false,
    shareIntent: null,
    resetShareIntent: () => {},
  };
}

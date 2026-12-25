import { useEffect } from 'react';
import type { AppearanceMode } from '../types/appearance';

/**
 * Apply the saved light/dark/device preference and clean up device-theme listeners when it changes.
 */
export function useAppearance(mode: AppearanceMode) {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        mode === 'system' ? (media.matches ? 'dark' : 'light') : mode;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [mode]);
}

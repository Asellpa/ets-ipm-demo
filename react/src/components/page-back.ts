import { createContext, useContext, useLayoutEffect, type MutableRefObject } from 'react';

type Options = { blocked?: boolean; keepDraft?: boolean };
export type LocalBack = Options & { close: () => void };

export const PageBack = createContext<MutableRefObject<LocalBack | null> | null>(null);

// A detail view can close without leaving its page. Register only while open,
// so saving or cancelling normally also removes the local Back action.
export function useLocalBack(close?: () => void, { blocked, keepDraft }: Options = {}) {
  const back = useContext(PageBack);
  useLayoutEffect(() => {
    if (!back || !close) return;
    const action = { close, blocked, keepDraft };
    back.current = action;
    return () => {
      if (back.current === action) back.current = null;
    };
  }, [back, close, blocked, keepDraft]);
}

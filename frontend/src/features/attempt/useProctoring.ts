import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProctoringEventType } from '../../api/types';

interface ProctoringOptions {
  enabled: boolean;
  trackedEvents: ProctoringEventType[];
  onEvent: (type: ProctoringEventType, details?: string) => void;
}

const isFullscreenNow = () => typeof document !== 'undefined' && document.fullscreenElement !== null;

/**
 * Wires browser signals to proctoring events. Only tracked event types are
 * reported, and copy/paste/right-click are blocked only when tracked.
 *
 * A tab switch also blurs the window. The blur handler waits a moment and
 * skips the blur when the page turned hidden, so one action is one event.
 */
export function useProctoring({ enabled, trackedEvents, onEvent }: ProctoringOptions) {
  const [isFullscreen, setIsFullscreen] = useState(isFullscreenNow);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const tracked = new Set(trackedEvents);
    const report = (type: ProctoringEventType, details?: string) => {
      if (tracked.has(type)) {
        onEventRef.current(type, details);
      }
    };
    let blurTimer: ReturnType<typeof setTimeout> | undefined;

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        report('tab_switch');
      }
    };
    const onBlur = () => {
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (document.visibilityState === 'hidden' && tracked.has('tab_switch')) {
          return;
        }
        if (!document.hasFocus()) {
          report('window_blur');
        }
      }, 200);
    };
    const onFullscreenChange = () => {
      const now = isFullscreenNow();
      setIsFullscreen(now);
      if (!now) {
        report('fullscreen_exit');
      }
    };
    const block = (type: ProctoringEventType) => (event: Event) => {
      if (tracked.has(type)) {
        event.preventDefault();
        report(type);
      }
    };
    const onCopy = block('copy_attempt');
    const onPaste = block('paste_attempt');
    const onContextMenu = block('right_click_attempt');

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('paste', onPaste);
    document.addEventListener('contextmenu', onContextMenu);

    return () => {
      clearTimeout(blurTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('contextmenu', onContextMenu);
    };
  }, [enabled, trackedEvents]);

  const requestFullscreen = useCallback(async () => {
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      // Denied or unsupported (e.g. iOS Safari). The overlay stays up with an explanation.
    }
  }, []);

  return { isFullscreen, requestFullscreen };
}

export async function exitFullscreenQuietly(): Promise<void> {
  if (isFullscreenNow()) {
    try {
      await document.exitFullscreen();
    } catch {
      // Ignore: the browser may already be leaving fullscreen.
    }
  }
}

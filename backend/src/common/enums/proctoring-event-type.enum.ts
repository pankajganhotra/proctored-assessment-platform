export enum ProctoringEventType {
  TabSwitch = 'tab_switch',
  WindowBlur = 'window_blur',
  FullscreenExit = 'fullscreen_exit',
  CopyAttempt = 'copy_attempt',
  PasteAttempt = 'paste_attempt',
  RightClickAttempt = 'right_click_attempt',
}

export const ALL_PROCTORING_EVENT_TYPES = Object.values(ProctoringEventType);

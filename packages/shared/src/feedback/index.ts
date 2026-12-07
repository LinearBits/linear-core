export * from './types';
export * from './feedbackApi';
// adminFeedbackApi is not re-exported: learner code imports this barrel, and
// the console imports the leaf module directly.
export {
  capturePageContext,
  captureDiagnostics,
  capturedClientErrors,
  describePageContext,
  inferRoute,
  installFeedbackErrorCapture,
  resetFeedbackErrorCapture,
  type CapturePageContextOptions,
} from './pageContext';
export {
  isFeedbackAvailable,
  openFeedbackDialog,
  onFeedbackSubmitted,
  onOpenFeedback,
  subscribeFeedbackAvailability,
  type FeedbackSubmitted,
  type OpenFeedbackOptions,
} from './feedbackBus';
export {
  captureViewportScreenshot,
  revokeScreenshot,
  screenshotCaptureSupported,
  ScreenshotError,
  type CapturedScreenshot,
  type ScreenshotFailure,
} from './screenshot';
export { FeedbackLauncher, type FeedbackLauncherProps } from './FeedbackLauncher';
// Bus-only and light: safe for content pages to import without the dialogs.
export { FeedbackPrompt, type FeedbackPromptProps } from './FeedbackPrompt';
export { feedbackTargetKey, feedbackTargetLabel, normalizeFeedbackTarget } from './feedbackTarget';
// FeedbackDialog and OperatorReportDialog are deliberately not re-exported: the
// launcher lazy-loads them, and a static re-export here would pull both dialogs
// and their stylesheet back into every page that imports this barrel. Hosts
// that render one directly import its leaf module.

/*
 * feedbackDraft, useScreenshotAttachment and feedbackShell are deliberately NOT
 * re-exported. They exist so the reporter dialog and the operator dialog share
 * one implementation of the parts that must not drift — the capture lifecycle,
 * the draft whitelist, the panel chrome — and they are still being shaped by
 * that job. Publishing them would freeze internals as API for callers that do
 * not exist yet. A third feedback surface should widen this barrel on purpose,
 * not inherit it by accident.
 */

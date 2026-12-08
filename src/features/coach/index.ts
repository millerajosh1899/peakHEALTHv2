export { CoachScreen, type CoachClientFactory } from "./components/CoachScreen";
export { AskBox } from "./components/AskBox";
export { CoachHeader } from "./components/CoachHeader";
export { CoachMarkdown } from "./components/CoachMarkdown";
export { CoachThread } from "./components/CoachThread";
export { DailyCheckInCard } from "./components/DailyCheckInCard";
export { HistoryDrawer } from "./components/HistoryDrawer";
export { ThinkingIndicator } from "./components/ThinkingIndicator";
export { WelcomeState } from "./components/WelcomeState";
export {
  COACH_FOOTNOTE,
  COACH_SYNC_WAIT_MS,
  NOT_CONNECTED_MESSAGE,
  STARTER_PROMPTS,
  THINKING_MESSAGE,
  buildHistory,
  groupHistory,
  historyItems,
  itemPreview,
  stopMessage,
  syncWithin,
  toSessionTurn,
  type ConversationItem,
  type HistoryGroup,
  type HistoryGroupLabel,
  type SessionTurn,
} from "./logic/conversation";
export { parseInline, parseRichText, type InlineSpan, type RichBlock } from "./logic/markdown";

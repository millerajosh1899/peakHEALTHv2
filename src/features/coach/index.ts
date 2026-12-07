export { CoachScreen, type CoachClientFactory } from "./components/CoachScreen";
export { AskBox } from "./components/AskBox";
export { CoachThread } from "./components/CoachThread";
export { DailyCheckInCard } from "./components/DailyCheckInCard";
export {
  COACH_FOOTNOTE,
  COACH_SYNC_WAIT_MS,
  NOT_CONNECTED_MESSAGE,
  THINKING_MESSAGE,
  buildConversation,
  buildHistory,
  newestDaily,
  stopMessage,
  syncWithin,
  type ConversationEntry,
  type SessionTurn,
} from "./logic/conversation";

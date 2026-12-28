import { isEngineeringInterface } from "../studioInterface";

// The engineering interface's words for T3's sentences, keyed on T3's text. Studio's build sends
// T3's `gt()` and `msg()` text through here (`studioGtReact.tsx`), so T3's files keep their own.
const ENGINEERING_WORDS: ReadonlyMap<string, string> = new Map([
  // The timeline (`chat/MessagesTimeline.logic.ts`, `chat/MessagesTimeline.tsx`).
  ["Superseded attempt", "Interrupted by a new message"],
  ["Load earlier turns", "Show earlier messages"],
  ["Loading earlier turns…", "Showing earlier messages…"],
  ["Try another way from here", "New chat from this response"],
  ["Reply to this response", "Reply"],
  ["Sent while it worked", "Sent during a task"],
  ["Edit from here", "Edit message"],
  ["Edit from here?", "Edit message?"],
  [
    "Rewind chat to before this message. Your prompt and attachments return to the composer. “Revert files too” also undoes your own edits.",
    "Messages after this point are removed. The message and its attachments return to the chat box. “Revert files too” also undoes your own edits.",
  ],
  // What the agent asks approval for (`chat/TimelinePendingApprovalRow.tsx`).
  ["Asks to go ahead", "Approval required"],
  ["Asks to change files", "Approval required: change files"],
  ["Asks to read a file", "Approval required: read a file"],
  ["Asks for access", "Approval required: access"],
  [
    "The AI agent has stopped. Stop this work and ask again to answer it.",
    "The agent has stopped. Stop this task and send the request again.",
  ],
  // The composer (`chat/ChatComposer.tsx`) and its "/" menu (`chat/useComposerMenuItems.ts`).
  ["Enable a provider in Settings", "Sign in to an agent in Settings"],
  [
    "Enable a provider in Settings to send a message",
    "Sign in to an agent in Settings to send a message",
  ],
  ["Choose a project above to start a thread", "Choose a project to start a chat"],
  ["Switch response model for this thread", "Switch the model for this chat"],
  [
    "Type your own answer, or leave this blank to use the selected option",
    "Type an answer, or leave blank to use the selected option",
  ],
  ["Show or hide the chats", "Toggle sidebar"],
  // Settings, the sidebar, the command palette and keybindings name a project's chats one way (law 2).
  ["Threads", "Chats"],
]);

/** T3's text in the engineering interface's words, where it has its own; else as given. */
export function engineeringWords(text: string): string {
  return isEngineeringInterface() ? (ENGINEERING_WORDS.get(text) ?? text) : text;
}

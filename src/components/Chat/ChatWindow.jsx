import MessageList from "./MessageList";
import ChatInput from "./ChatInput";

export default function ChatWindow() {
  return (
    <div className="flex flex-col h-full w-full min-w-0">
      <MessageList />
      <ChatInput />
    </div>
  );
}

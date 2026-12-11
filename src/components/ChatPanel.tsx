import { useEffect, useRef, useState } from 'react';
import type { ChatMessageItem } from '../types/protocol';
import type { SessionPhase } from '../hooks/useOmegleSession';

interface ChatPanelProps {
  messages: ChatMessageItem[];
  phase: SessionPhase;
  partnerTyping: boolean;
  sharedInterests: string[];
  elapsedLabel: string;
  escArmed: boolean;
  onSendMessage: (text: string) => void;
  onTypingChange: (hasText: boolean) => void;
  onNextMatch: () => void;
  onStopChat: () => void;
  onReturnToLobby: () => void;
}

export function ChatPanel({
  messages,
  phase,
  partnerTyping,
  sharedInterests,
  escArmed,
  onSendMessage,
  onTypingChange,
  onNextMatch,
  onStopChat,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

  useEffect(() => {
    if (phase === 'connected') {
      inputRef.current?.focus();
    }
  }, [phase]);

  function submitCurrentDraft() {
    const trimmed = draft.trim();
    if (!trimmed || phase !== 'connected') return;
    onSendMessage(trimmed);
    setDraft('');
    onTypingChange(false);
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCurrentDraft();
    }
  }

  function handleInputChange(value: string) {
    setDraft(value);
    onTypingChange(value.trim().length > 0);
  }

  function handleStopClick() {
    if (phase === 'ended') {
      onNextMatch();
    } else if (phase === 'connected') {
      if (escArmed) {
        onNextMatch();
      } else {
        onStopChat();
      }
    } else {
      onStopChat();
    }
  }

  const isDisabled = phase !== 'connected';

  // Determine Stop button label & appearance matching OG Omegle exactly
  let stopPrimaryText = 'Stop';
  let stopSecondaryText = 'Esc';
  let stopButtonClass = 'border-[#c2c2c2] bg-gradient-to-b from-[#fbfbfb] to-[#eaeaea] text-[#333] hover:from-white hover:to-[#dfdfdf] active:to-[#d0d0d0]';

  if (phase === 'ended') {
    stopPrimaryText = 'New';
    stopSecondaryText = 'Esc';
    stopButtonClass = 'border-[#2672bf] bg-gradient-to-b from-[#3b92ea] to-[#1c6fc7] text-white hover:from-[#499cf0] hover:to-[#1762b3] active:to-[#125399] font-bold shadow-sm';
  } else if (escArmed) {
    stopPrimaryText = 'Really?';
    stopSecondaryText = 'Esc';
    stopButtonClass = 'border-[#ea6500] bg-gradient-to-b from-[#ff8c2b] to-[#ea6500] text-white hover:from-[#ff9840] hover:to-[#db5c00] active:to-[#c65100] font-bold shadow-sm';
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Classic OG Omegle message view area */}
      <div className="chat-scroll flex-1 overflow-y-auto px-4 py-3 font-sans text-sm leading-relaxed sm:text-[14px]">
        {/* Top welcome banner in classic Omegle grey/system text */}
        <div className="mb-2 text-[#555555] select-none text-[13px] leading-snug">
          {sharedInterests.length > 0 ? (
            <span>
              You&apos;re now chatting with a random stranger who also likes{' '}
              <strong className="text-[#222222] font-semibold">{sharedInterests.join(', ')}</strong>. Say hi!
            </span>
          ) : (
            <span>You&apos;re now chatting with a random stranger. Say hi!</span>
          )}
        </div>

        {phase === 'searching' && messages.length === 0 && (
          <div className="py-2 text-[#777777] italic text-[13px]">
            Looking for someone you can chat with...
          </div>
        )}

        {messages.map((msg) => {
          if (msg.sender === 'system') {
            return (
              <div
                key={msg.id}
                className="py-1 text-[#666666] text-[13px] font-medium"
              >
                {msg.text}
              </div>
            );
          }

          const isYou = msg.sender === 'you';

          return (
            <div key={msg.id} className="py-0.5 break-words">
              <span
                className="mr-1.5 font-bold select-none"
                style={{
                  color: isYou ? '#FF0000' : '#0000FF',
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
              >
                {isYou ? 'You:' : 'Stranger:'}
              </span>
              <span className="text-black font-normal">{msg.text}</span>
            </div>
          );
        })}

        {partnerTyping && phase === 'connected' && (
          <div className="py-1 text-[#777777] italic text-[12px] select-none">
            Stranger is typing...
          </div>
        )}

        {phase === 'ended' && (
          <div className="mt-3 pt-2 border-t border-[#ececec]">
            <div className="text-[#666666] text-[13px] font-semibold mb-2">
              Stranger has disconnected.
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Classic OG Omegle Bottom Control Bar (Stop [Esc] | Input Area | Send [Enter]) */}
      <div className="border-t border-[#c0c0c0] bg-[#f8f8f8] p-1.5 sm:p-2">
        <div className="flex items-stretch gap-1.5 sm:gap-2">
          {/* Exact OG Omegle Stop / Really? / New Button */}
          <button
            type="button"
            onClick={handleStopClick}
            className={`flex min-w-[70px] sm:min-w-[85px] h-[52px] sm:h-[56px] flex-col items-center justify-center rounded-[3px] border px-2 select-none transition-all active:scale-[0.98] ${stopButtonClass}`}
          >
            <span className="text-[14px] sm:text-[15px] font-bold leading-tight">
              {stopPrimaryText}
            </span>
            <span
              className={`text-[10px] uppercase font-mono tracking-wider ${
                phase === 'ended' || escArmed ? 'text-white/80' : 'text-[#888888]'
              }`}
            >
              {stopSecondaryText}
            </span>
          </button>

          {/* Center Message Input Field */}
          <div className="relative flex-1 min-w-0">
            <textarea
              ref={inputRef}
              rows={2}
              value={draft}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isDisabled}
              maxLength={1000}
              placeholder={
                phase === 'connected'
                  ? 'Type your message and press Enter to send...'
                  : phase === 'searching'
                    ? 'Connecting...'
                    : 'Stranger disconnected'
              }
              className="h-[52px] sm:h-[56px] w-full resize-none rounded-[2px] border border-[#b8b8b8] bg-white px-3 py-2 text-[14px] text-black placeholder:text-[#999999] focus:border-[#4d90fe] focus:outline-none focus:ring-1 focus:ring-[#4d90fe] disabled:cursor-not-allowed disabled:bg-[#f2f2f2] disabled:text-[#888888]"
            />
          </div>

          {/* Exact OG Omegle Send Button */}
          <button
            type="button"
            onClick={submitCurrentDraft}
            disabled={isDisabled || draft.trim().length === 0}
            className="flex min-w-[70px] sm:min-w-[85px] h-[52px] sm:h-[56px] flex-col items-center justify-center rounded-[3px] border border-[#b8b8b8] bg-gradient-to-b from-[#fbfbfb] to-[#eaeaea] px-2 text-[#333333] select-none hover:from-white hover:to-[#dfdfdf] active:to-[#d0d0d0] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:from-[#fbfbfb] disabled:hover:to-[#eaeaea] transition-all"
          >
            <span className="text-[14px] sm:text-[15px] font-bold leading-tight">
              Send
            </span>
            <span className="text-[10px] uppercase font-mono tracking-wider text-[#888888]">
              Enter
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

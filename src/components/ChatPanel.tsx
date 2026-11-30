import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../game/store';
import { formatChatTime } from '../game/chat';
import {
  CHAT_PRESETS,
  CHAT_WIDTH_MIN,
  CHAT_WIDTH_MAX,
  CHAT_HEIGHT_MIN,
  CHAT_HEIGHT_MAX,
} from '../lib/storage';
import { IconSend } from './icons';

/** The chat panel body: messages + input. Used in the desktop rail and in
 *  the mobile bottom sheet. */
export function ChatPanel() {
  const chat = useGameStore((s) => s.chat);
  const sendChat = useGameStore((s) => s.sendChat);
  const chatSize = useGameStore((s) => s.chatSize);
  const setChatSize = useGameStore((s) => s.setChatSize);
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  const send = () => {
    if (!draft.trim()) return;
    sendChat(draft);
    setDraft('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-ink">
          Chat
        </h3>
        <div className="flex items-center gap-1" role="group" aria-label="Chat panel size">
          {(['S', 'M', 'L'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setChatSize(CHAT_PRESETS[p])}
              aria-pressed={chatSize.preset === p}
              className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold transition ${
                chatSize.preset === p
                  ? 'bg-accent text-ink'
                  : 'border border-line text-muted hover:bg-ink/5'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-2" aria-live="polite">
        {chat.length === 0 && (
          <p className="py-2 text-[13px] text-muted">
            No messages yet — say hello to the table.
          </p>
        )}
        {chat.map((m) => (
          <div key={m.id} className="py-1">
            {m.kind === 'system' ? (
              <p className="text-center text-xs italic text-muted">{m.text}</p>
            ) : (
              <>
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`truncate text-[13px] font-bold ${m.kind === 'bot' ? 'text-accent' : 'text-ink'}`}
                  >
                    {m.senderName}
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted">
                    {formatChatTime(m.at)}
                  </span>
                </div>
                <p className="text-[13px] leading-snug text-ink/85">{m.text}</p>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="flex gap-2 border-t border-line p-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send();
          }}
          placeholder="Message the table…"
          maxLength={500}
          aria-label="Chat message"
          className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-ink/[0.04] px-3 text-sm text-ink placeholder:text-ink/40 focus:outline-2 focus:outline-accent"
        />
        <button
          onClick={send}
          disabled={!draft.trim()}
          aria-label="Send chat message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-ink transition hover:bg-[#6A4DF0] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <IconSend />
        </button>
      </div>
    </div>
  );
}

/**
 * Bottom-right corner drag handle for the desktop rail. Dragging left
 * widens the rail, dragging right narrows it (280–480px). The size is
 * remembered in localStorage.
 */
export function RailResizeHandle() {
  const chatSize = useGameStore((s) => s.chatSize);
  const setChatSize = useGameStore((s) => s.setChatSize);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startWidth: chatSize.width };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const width = Math.min(
      CHAT_WIDTH_MAX,
      Math.max(CHAT_WIDTH_MIN, drag.startWidth + (drag.startX - e.clientX)),
    );
    setChatSize({ ...chatSize, width, preset: chatSize.preset });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div
      role="separator"
      aria-label="Drag to resize the chat panel"
      aria-orientation="vertical"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      className="absolute bottom-2 right-2 z-10 flex h-7 w-7 cursor-nwse-resize touch-none items-center justify-center rounded-lg border border-line bg-surface text-muted shadow-md hover:text-ink"
      title="Drag to resize the chat panel"
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M13 1 L1 13" />
        <path d="M13 6 L6 13" />
        <path d="M13 11 L11 13" />
      </svg>
    </div>
  );
}

/**
 * Top drag handle for the mobile chat sheet. Dragging up grows the sheet,
 * dragging down shrinks it (240–520px).
 */
export function SheetResizeHandle() {
  const chatSize = useGameStore((s) => s.chatSize);
  const setChatSize = useGameStore((s) => s.setChatSize);
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = { startY: e.clientY, startHeight: chatSize.height };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const height = Math.min(
      CHAT_HEIGHT_MAX,
      Math.max(CHAT_HEIGHT_MIN, drag.startHeight + (drag.startY - e.clientY)),
    );
    setChatSize({ ...chatSize, height, preset: chatSize.preset });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div
      role="separator"
      aria-label="Drag to resize the chat sheet"
      aria-orientation="horizontal"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      className="flex h-6 w-full cursor-ns-resize touch-none items-center justify-center"
      title="Drag to resize the chat sheet"
    >
      <span className="h-1.5 w-12 rounded-full bg-ink/25" />
    </div>
  );
}

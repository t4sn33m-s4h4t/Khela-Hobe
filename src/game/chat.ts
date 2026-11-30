/**
 * Khela Hobe — in-game chat.
 *
 * Chat lives for the current game session only (kept in the Zustand store,
 * never persisted). Bots post occasional canned banter — reactions to duels
 * and round wins — so the chat feels alive in bot mode.
 */

export type ChatKind = 'chat' | 'system' | 'bot';

export interface ChatMessage {
  id: number;
  /** null for system messages */
  senderId: number | null;
  senderName: string;
  text: string;
  /** epoch ms */
  at: number;
  kind: ChatKind;
}

/** "14:32" style clock time for a message. */
export function formatChatTime(at: number): string {
  const d = new Date(at);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export type BanterKind = 'play' | 'duelWin' | 'roundWin' | 'vote' | 'crowd';

/** Canned funny political banter. Bots never insult a real person — the
 *  jokes are about slogans, speeches, election drama and the game itself. */
export const BANTER: Record<BanterKind, string[]> = {
  play: [
    'This card has never lost a speech contest. Watch and learn.',
    'I played my trump card early. Bold? Yes. Regret? Also yes.',
    'My card once promised a bridge and actually built a speech about it.',
    'Careful — this one has a slogan for every occasion.',
    'I have been saving this one since the last election.',
  ],
  duelWin: [
    'The people have spoken! (Well, the panel has.)',
    'Another duel, another victory speech. I had it ready since morning.',
    'My card wins again. The opposition may now file a complaint.',
    'That was not a duel, that was a press conference.',
    'Democracy in action — and it voted for me!',
  ],
  roundWin: [
    'Round mine! I am already drafting the victory rally.',
    'One round down, five to go. The campaign continues!',
    'They said it could not be done. They were my opponents.',
    'I would like to thank my voters, my slogan writers, and my loudspeaker.',
  ],
  vote: [
    'I voted with my heart. And with the fame charts.',
    'My vote is final. Unlike most election promises.',
    'Tough choice. Both of them have excellent posters.',
    'I voted for the better slogan. Obviously.',
  ],
  crowd: [
    'The crowd has decided! Long live the crowd!',
    'When in doubt, ask the crowd. The crowd always knows.',
  ],
};

/** Pick one banter line of a kind, using the caller's rng. */
export function pickBanter(kind: BanterKind, rng: () => number): string {
  const lines = BANTER[kind];
  return lines[Math.floor(rng() * lines.length)];
}

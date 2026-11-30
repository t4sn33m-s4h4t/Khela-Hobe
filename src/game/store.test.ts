// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './store';
import { createGame, finishDealing } from './engine';
import type { RoomState } from './net';

function freshGame(playerCount = 3) {
  const store = useGameStore.getState();
  store.startGame(playerCount, 'normal');
  useGameStore.getState().finishDealing();
}

/** A bot-mode game re-skinned as a multiplayer game: every seat is human. */
function freshMultiplayerGame(playerCount = 3) {
  freshGame(playerCount);
  const game = useGameStore.getState().game!;
  useGameStore.setState({
    game: {
      ...game,
      players: game.players.map((p) => ({ ...p, isHuman: true })),
    },
    room: hostRoom(),
  });
}

function hostRoom(overrides: Partial<RoomState> = {}): RoomState {
  return {
    mode: 'host',
    code: 'KH-TEST',
    mySeat: 0,
    myName: 'You',
    lobby: {
      code: 'KH-TEST',
      players: [
        { peerId: 'host', seat: 0, name: 'You' },
        { peerId: 'p1', seat: 1, name: 'Rafi' },
        { peerId: 'p2', seat: 2, name: 'Nusrat' },
      ],
      teamPicks: [],
      teamMode: false,
      pickTurn: null,
      started: true,
    },
    connected: true,
    hostLeft: false,
    error: null,
    kickVote: null,
    kickCooldowns: {},
    ...overrides,
  };
}

beforeEach(() => {
  useGameStore.setState({
    game: null,
    chat: [],
    chatSeq: 0,
    turnDeadline: null,
    room: null,
    ui: {
      selectedCardId: null,
      showCollection: false,
      showRules: false,
      detailCardId: null,
      showLog: false,
      showChat: false,
    },
  });
});

describe('in-game chat', () => {
  it('sendChat adds a message with name, text and time, and mirrors it to the log', () => {
    freshGame();
    const before = Date.now();
    useGameStore.getState().sendChat('Hello table!');
    const { chat, game } = useGameStore.getState();
    expect(chat).toHaveLength(1);
    expect(chat[0].senderName).toBe('You');
    expect(chat[0].text).toBe('Hello table!');
    expect(chat[0].at).toBeGreaterThanOrEqual(before);
    const lastLog = game!.log[game!.log.length - 1];
    expect(lastLog.kind).toBe('chat');
    expect(lastLog.text).toContain('Hello table!');
  });

  it('ignores blank messages', () => {
    freshGame();
    useGameStore.getState().sendChat('   ');
    expect(useGameStore.getState().chat).toHaveLength(0);
  });

  it('does not add the same remote message twice (host broadcasts chat + state)', () => {
    freshGame();
    const store = useGameStore.getState();
    store.addChatMessage(
      { id: 7, senderId: 1, senderName: 'Rafi', text: 'Hi!', kind: 'chat', at: 123 },
      { remote: true },
    );
    store.addChatMessage(
      { id: 7, senderId: 1, senderName: 'Rafi', text: 'Hi!', kind: 'chat', at: 123 },
      { remote: true },
    );
    expect(useGameStore.getState().chat).toHaveLength(1);
  });

  it('caps the chat history at 100 messages', () => {
    freshGame();
    const store = useGameStore.getState();
    for (let i = 0; i < 120; i++) {
      store.addChatMessage({ senderId: 0, senderName: 'You', text: `m${i}`, kind: 'chat' });
    }
    const { chat } = useGameStore.getState();
    expect(chat).toHaveLength(100);
    expect(chat[0].text).toBe('m20');
  });
});

describe('turn timer expiry', () => {
  it('solo mode auto-plays a card for the human instead of kicking them', () => {
    freshGame();
    const before = useGameStore.getState().game!;
    const handSize = before.players[0].hand.length;
    useGameStore.getState().expireTurn();
    const after = useGameStore.getState().game!;
    expect(after.players[0].hand.length).toBe(handSize - 1);
    expect(after.playedThisRound).toHaveLength(1);
    expect(after.players[0].kicked).toBeUndefined();
    expect(after.currentTurn).toBe(1);
  });

  it('multiplayer host kicks the idle player and announces it in chat and log', () => {
    freshMultiplayerGame();
    // Human plays first so it is player 1's turn.
    const g = useGameStore.getState().game!;
    useGameStore.getState().playCardAs(0, g.players[0].hand[0]);
    expect(useGameStore.getState().game!.currentTurn).toBe(1);
    useGameStore.getState().expireTurn();
    const { game, chat } = useGameStore.getState();
    expect(game!.players[1].kicked).toBe(true);
    expect(game!.players[1].away).toBe(true);
    expect(game!.log[game!.log.length - 1].kind).toBe('kick');
    expect(chat[chat.length - 1].text).toContain('kicked for being idle');
  });

  it('an away player’s turn is auto-played instead of kicking them again', () => {
    freshMultiplayerGame();
    const g = useGameStore.getState().game!;
    useGameStore.getState().playCardAs(0, g.players[0].hand[0]);
    // Mark player 1 away first (disconnect), then expire their turn.
    useGameStore.getState().kickPlayerAction(1, 'disconnect');
    // kickPlayerAction with 'disconnect' marks away but not kicked.
    const afterKick = useGameStore.getState().game!;
    expect(afterKick.players[1].away).toBe(true);
    expect(afterKick.players[1].kicked).toBe(false);
    useGameStore.getState().expireTurn();
    const after = useGameStore.getState().game!;
    expect(after.playedThisRound.length).toBe(2);
    expect(after.currentTurn).toBe(2);
  });
});

describe('vote-to-kick through the store', () => {
  it('requestKickVote opens a vote with the initiator as an automatic YES', () => {
    freshMultiplayerGame();
    useGameStore.getState().requestKickVote(1);
    const { room } = useGameStore.getState();
    expect(room!.kickVote).not.toBeNull();
    expect(room!.kickVote!.targetId).toBe(1);
    expect(room!.kickVote!.yes).toEqual([0]);
  });

  it('a passed kick vote removes the player and announces it', () => {
    freshMultiplayerGame();
    const vote = {
      targetId: 1,
      initiatorId: 0,
      yes: [0, 2],
      no: [],
      startedAt: 0,
      endsAt: Date.now() + 30000,
    };
    useGameStore.setState({ room: hostRoom({ kickVote: vote }) });
    useGameStore.getState().resolveKickVote();
    const { game, room, chat } = useGameStore.getState();
    expect(game!.players[1].kicked).toBe(true);
    expect(room!.kickVote).toBeNull();
    expect(chat[chat.length - 1].text).toContain('kicked by vote');
  });

  it('a failed kick vote clears the vote and starts the 2-minute cooldown', () => {
    freshMultiplayerGame();
    const vote = {
      targetId: 1,
      initiatorId: 0,
      yes: [0],
      no: [2],
      startedAt: 0,
      endsAt: Date.now() + 30000,
    };
    useGameStore.setState({ room: hostRoom({ kickVote: vote }) });
    const before = Date.now();
    useGameStore.getState().resolveKickVote();
    const { room, chat } = useGameStore.getState();
    expect(room!.kickVote).toBeNull();
    expect(room!.kickCooldowns[1]).toBeGreaterThanOrEqual(before + 110_000);
    expect(chat[chat.length - 1].text).toContain('failed');
  });

  it('a host cannot start a second kick vote while one is active', () => {
    freshMultiplayerGame();
    const vote = {
      targetId: 1,
      initiatorId: 0,
      yes: [0],
      no: [],
      startedAt: 0,
      endsAt: Date.now() + 30000,
    };
    useGameStore.setState({ room: hostRoom({ kickVote: vote }) });
    useGameStore.getState().requestKickVote(2);
    expect(useGameStore.getState().room!.kickVote!.targetId).toBe(1);
  });
});

describe('multiplayer routing', () => {
  it('createGame with lobby names is covered by the host start path', () => {
    // The engine-level guarantee: a game built from lobby seats keeps the
    // same player count and deals 6 cards each.
    const game = createGame(3, 'normal', () => 0.5, 1);
    const finished = finishDealing(game);
    expect(finished.players.length).toBe(3);
    expect(finished.players.every((p) => p.hand.length === 6)).toBe(true);
  });
});

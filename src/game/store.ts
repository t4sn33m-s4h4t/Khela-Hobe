import { create } from 'zustand';
import {
  createGame,
  finishDealing,
  playCard,
  beginDuels,
  castVote,
  crowdDraw,
  advanceDuel,
  nextRound,
  beginFinalDuel,
  botChooseCard,
  botChooseVote,
  kickPlayer,
  markAway,
  autoPlayTurn,
  autoVote,
  logChat,
  type Difficulty,
  type GameState,
} from './engine';
import {
  loadSettings,
  saveSettings,
  loadStats,
  saveStats,
  loadChatSize,
  saveChatSize,
  type Settings,
  type Stats,
  type ChatSize,
} from '../lib/storage';
import { sfx } from './sound';
import {
  pickBanter,
  type ChatMessage,
  type BanterKind,
} from './chat';
import {
  KICK_COOLDOWN_MS,
  startKickVote,
  castKickVote,
  kickVotePassed,
  eligibleVoterCount,
  canStartKickVote,
} from './kick';
import {
  generateRoomCode,
  isValidGameState,
  type LobbyState,
  type RoomState,
} from './net';
import { createHostConnection, createClientConnection, type NetConnection, type NetHandlers } from './netClient';
import { pickTeam } from './teams';

export interface UiState {
  selectedCardId: string | null;
  showCollection: boolean;
  showRules: boolean;
  detailCardId: string | null;
  showLog: boolean;
  showChat: boolean;
}

interface GameStore {
  game: GameState | null;
  settings: Settings;
  stats: Stats;
  ui: UiState;
  /** card ids the human played this match (for the favourite-card stat) */
  humanPlayed: string[];
  /** in-game chat (current session only, never persisted) */
  chat: ChatMessage[];
  chatSeq: number;
  chatSize: ChatSize;
  /** epoch ms when the current turn/duel expires (solo + host drive it) */
  turnDeadline: number | null;
  /** multiplayer session (null = bot mode) */
  room: RoomState | null;
  startGame: (playerCount: number, difficulty: Difficulty, opts?: { teamPicks?: (string | null)[] }) => void;
  finishDealing: () => void;
  playCard: (cardId: string) => void;
  playCardAs: (playerId: number, cardId: string) => void;
  beginDuels: () => void;
  castVote: (cardId: string) => void;
  castVoteAs: (voterId: number, cardId: string) => void;
  crowdDraw: () => void;
  advanceDuel: () => void;
  nextRound: () => void;
  beginFinalDuel: () => void;
  rematch: () => void;
  toSetup: () => void;
  setSettings: (patch: Partial<Settings>) => void;
  setUi: (patch: Partial<UiState>) => void;
  selectCard: (id: string | null) => void;
  /* chat */
  sendChat: (text: string) => void;
  addChatMessage: (
    msg: Omit<ChatMessage, 'id' | 'at'> & { id?: number; at?: number },
    opts?: { remote?: boolean; mirrorLog?: boolean },
  ) => void;
  botBanter: (kind: BanterKind, botId: number) => void;
  setChatSize: (size: ChatSize) => void;
  /* turn timer / idle fallbacks */
  setTurnDeadline: (ms: number | null) => void;
  expireTurn: () => void;
  autoPlayPlayer: (playerId: number) => void;
  autoVotePlayer: (voterId: number) => void;
  kickPlayerAction: (playerId: number, reason: 'idle' | 'vote' | 'disconnect') => void;
  /* multiplayer */
  createRoom: (name: string, teamMode: boolean) => Promise<string | null>;
  joinRoom: (code: string, name: string) => Promise<boolean>;
  leaveRoom: () => void;
  lobbyPickTeam: (teamId: string) => void;
  startLobbyGame: () => void;
  requestKickVote: (targetId: number) => void;
  castKickVoteAction: (yes: boolean) => void;
  resolveKickVote: () => void;
  broadcastIfHost: () => void;
}

const rng = () => Math.random();

/** Live PeerJS connection (module level — not serializable state). */
let netConn: NetConnection | null = null;
/** This client's own PeerJS id (client mode). */
let myPeerId = '';
/** Join timeout guard. */
let joinTimer: ReturnType<typeof setTimeout> | undefined;
/** Last bot banter (throttle: at most one per 4s). */
let lastBanterAt = 0;
/** The seat index of the local player. 0 in bot mode. */
function localSeat(s: GameStore): number {
  return s.room ? s.room.mySeat : 0;
}

function recordGameOver(get: () => GameStore, set: (p: Partial<GameStore>) => void) {
  const { game, stats, humanPlayed, room } = get();
  if (room) return; // stats are for bot mode only
  if (!game || game.phase !== 'gameOver' || game.championId === null) return;
  const humanWon = game.championId === 0;
  const roundsWon = game.players[0]?.roundWins ?? 0;
  const fav = humanPlayed.length
    ? humanPlayed.sort(
        (a, b) =>
          humanPlayed.filter((x) => x === b).length - humanPlayed.filter((x) => x === a).length,
      )[0]
    : stats.favouriteCardId;
  const nextStats: Stats = {
    gamesPlayed: stats.gamesPlayed + 1,
    wins: stats.wins + (humanWon ? 1 : 0),
    roundsWon: stats.roundsWon + roundsWon,
    favouriteCardId: fav,
    lastPlayed: new Date().toISOString(),
  };
  saveStats(nextStats);
  set({ stats: nextStats });
}

export const useGameStore = create<GameStore>()((set, get) => {
  /* ---------------- multiplayer handlers (close over get/set) ---------------- */

  const broadcastState = () => {
    const { room, game, turnDeadline, chat } = get();
    if (room?.mode !== 'host' || !game || !netConn) return;
    netConn.broadcast({ type: 'state', game, turnDeadline, chat });
  };

  const broadcastLobby = () => {
    const { room } = get();
    if (room?.mode !== 'host' || !netConn) return;
    netConn.broadcast({ type: 'lobby', lobby: room.lobby });
  };

  const setRoom = (patch: Partial<RoomState>) => {
    const { room } = get();
    if (!room) return;
    set({ room: { ...room, ...patch } });
  };

  const hostHandlers: NetHandlers = {
    onLobby: () => {},
    onState: () => {},
    onChat: (message) => {
      // A client's chat: add + mirror to the log, then broadcast both so
      // every client sees the message and the updated log.
      get().addChatMessage(
        { id: message.id, senderId: message.senderId, senderName: message.senderName, text: message.text, kind: 'chat', at: message.at },
        { remote: false },
      );
      netConn?.broadcast({ type: 'chat', message });
      broadcastState();
    },
    onKickVote: () => {},
    onHostLeft: () => {},
    onAction: (peerId, msg) => {
      const { room, game } = get();
      if (!room || room.mode !== 'host') return;
      const seat = room.lobby.players.find((p) => p.peerId === peerId)?.seat;
      if (seat === undefined) return;
      if (msg.action === 'teamPick') {
        // Team picks are only valid before the game starts.
        if (!game) {
          const picks = pickTeam(room.lobby.teamPicks, seat, msg.teamId);
          if (!picks) return;
          const lobby: LobbyState = { ...room.lobby, teamPicks: picks };
          lobby.pickTurn = picks.indexOf(null) === -1 ? null : picks.indexOf(null);
          setRoom({ lobby });
          broadcastLobby();
        }
        return;
      }
      if (msg.action === 'kickVoteStart') {
        hostStartKickVote(seat, msg.targetId);
        return;
      }
      if (msg.action === 'kickVoteCast') {
        hostCastKickVote(seat, msg.yes);
        return;
      }
      if (msg.action === 'leave') {
        hostPlayerLeft(peerId);
        return;
      }
      if (!game) return;
      if (msg.action === 'playCard') {
        const next = playCard(game, seat, msg.cardId);
        if (next !== game) {
          set({ game: next });
          broadcastState();
        }
      } else if (msg.action === 'vote') {
        const next = castVote(game, seat, msg.cardId);
        if (next !== game) {
          set({ game: next });
          if (next.phase === 'duelResult' && get().settings.sound) sfx.win();
          broadcastState();
        }
      }
    },
    onPlayerJoined: (peerId, name) => {
      const { room } = get();
      if (!room || room.mode !== 'host') return;
      if (room.lobby.started) {
        netConn?.sendTo(peerId, { type: 'error', message: 'This game already started.' });
        return;
      }
      if (room.lobby.players.length >= 10) {
        netConn?.sendTo(peerId, { type: 'error', message: 'This room is full (10 players).' });
        return;
      }
      const seat = room.lobby.players.length;
      const lobby: LobbyState = {
        ...room.lobby,
        players: [...room.lobby.players, { peerId, seat, name }],
        teamPicks: room.lobby.teamMode
          ? [...room.lobby.teamPicks, null]
          : room.lobby.teamPicks,
      };
      setRoom({ lobby });
      get().addChatMessage(
        { senderId: null, senderName: 'System', text: `${name} joined the room.`, kind: 'system' },
        { mirrorLog: false },
      );
      broadcastLobby();
    },
    onPlayerLeft: (peerId) => hostPlayerLeft(peerId),
    onError: (message) => setRoom({ error: message }),
  };

  function hostPlayerLeft(peerId: string) {
    const { room, game } = get();
    if (!room || room.mode !== 'host') return;
    const seat = room.lobby.players.find((p) => p.peerId === peerId)?.seat;
    if (seat === undefined) return;
    const name = room.lobby.players[seat]?.name ?? `Player ${seat + 1}`;
    if (!game) {
      // Pre-game: remove from the lobby (and their team pick).
      const players = room.lobby.players.filter((p) => p.peerId !== peerId);
      const teamPicks = room.lobby.teamMode
        ? room.lobby.teamPicks.filter((_, i) => i !== seat)
        : room.lobby.teamPicks;
      // Seats are array indices — reindex after removal.
      const lobby: LobbyState = {
        ...room.lobby,
        players: players.map((p, i) => ({ ...p, seat: i })),
        teamPicks,
        pickTurn: room.lobby.teamMode ? teamPicks.indexOf(null) : null,
      };
      setRoom({ lobby });
      get().addChatMessage(
        { senderId: null, senderName: 'System', text: `${name} left the room.`, kind: 'system' },
        { mirrorLog: false },
      );
      broadcastLobby();
      return;
    }
    // Mid-game: mark away, auto-play takes over from here.
    const next = markAway(game, seat);
    set({ game: next });
    get().addChatMessage(
      { senderId: null, senderName: 'System', text: `${name} left the game — their cards will be auto-played.`, kind: 'system' },
      { mirrorLog: false },
    );
    broadcastState();
  }

  function hostStartKickVote(initiatorSeat: number, targetId: number) {
    const { room, game } = get();
    if (!room || room.mode !== 'host' || !game) return;
    const now = Date.now();
    if (
      !canStartKickVote({
        targetId,
        activeVote: room.kickVote,
        cooldowns: room.kickCooldowns,
        isBot: (id) => !game.players[id].isHuman,
        now,
      })
    ) {
      return;
    }
    const vote = startKickVote(targetId, initiatorSeat, now);
    setRoom({ kickVote: vote });
    netConn?.broadcast({ type: 'kickVote', vote });
    const targetName = game.players[targetId]?.name ?? `Player ${targetId + 1}`;
    const initiatorName = game.players[initiatorSeat]?.name ?? 'Someone';
    get().addChatMessage(
      { senderId: null, senderName: 'System', text: `${initiatorName} started a vote to kick ${targetName}.`, kind: 'system' },
      { mirrorLog: true },
    );
    broadcastState();
    if (kickVotePassed(vote, game.playerCount)) get().resolveKickVote();
  }

  function hostCastKickVote(voterSeat: number, yes: boolean) {
    const { room, game } = get();
    if (!room || !room.kickVote || !game) return;
    const next = castKickVote(room.kickVote, voterSeat, yes, Date.now());
    if (!next) return;
    setRoom({ kickVote: next });
    netConn?.broadcast({ type: 'kickVote', vote: next });
    if (kickVotePassed(next, game.playerCount)) {
      get().resolveKickVote();
    } else if (
      next.yes.length + next.no.length >= eligibleVoterCount(game.playerCount)
    ) {
      // Everyone voted — resolve now instead of waiting out the window.
      get().resolveKickVote();
    }
  }

  const clientHandlers: NetHandlers = {
    onLobby: (lobby) => {
      const { room } = get();
      if (!room || room.mode !== 'client') return;
      const me = lobby.players.find((p) => p.peerId === myPeerId);
      setRoom({ lobby, mySeat: me ? me.seat : room.mySeat, connected: true });
    },
    onState: (game, turnDeadline, chat) => {
      if (!isValidGameState(game)) return;
      const { room } = get();
      set({
        game,
        turnDeadline,
        chat,
        room: room ? { ...room, lobby: { ...room.lobby, started: true } } : room,
      });
    },
    onChat: (message) => {
      get().addChatMessage(
        { id: message.id, senderId: message.senderId, senderName: message.senderName, text: message.text, kind: message.kind, at: message.at },
        { remote: true },
      );
    },
    onKickVote: (vote) => setRoom({ kickVote: vote }),
    onHostLeft: () => setRoom({ hostLeft: true }),
    onAction: () => {},
    onPlayerJoined: () => {},
    onPlayerLeft: () => {},
    onError: (message) => setRoom({ error: message }),
  };

  /* ---------------- store ---------------- */

  return {
    game: null,
    settings: loadSettings(),
    stats: loadStats(),
    ui: {
      selectedCardId: null,
      showCollection: false,
      showRules: false,
      detailCardId: null,
      showLog: false,
      showChat: false,
    },
    humanPlayed: [],
    chat: [],
    chatSeq: 0,
    chatSize: loadChatSize(),
    turnDeadline: null,
    room: null,

    startGame: (playerCount, difficulty, opts = {}) => {
      const gameId = Date.now();
      const game = createGame(playerCount, difficulty, rng, gameId, opts);
      set({
        game,
        humanPlayed: [],
        chat: [],
        chatSeq: 0,
        turnDeadline: null,
        ui: { ...get().ui, selectedCardId: null, showCollection: false, showRules: false },
      });
      sfx.init();
    },

    finishDealing: () => {
      const { game } = get();
      if (!game) return;
      set({ game: finishDealing(game) });
      get().broadcastIfHost();
    },

    playCard: (cardId) => {
      const { game, room } = get();
      if (!game) return;
      if (room?.mode === 'client') {
        netConn?.sendToHost({ type: 'action', action: 'playCard', cardId });
        return;
      }
      get().playCardAs(localSeat(get()), cardId);
    },

    playCardAs: (playerId, cardId) => {
      const { game, settings } = get();
      if (!game) return;
      const next = playCard(game, playerId, cardId);
      if (next === game) return;
      if (settings.sound) sfx.play();
      set((s) => ({
        game: next,
        humanPlayed: playerId === localSeat(s) ? [...s.humanPlayed, cardId] : s.humanPlayed,
        ui: { ...s.ui, selectedCardId: null },
      }));
      get().broadcastIfHost();
    },

    beginDuels: () => {
      const { game } = get();
      if (!game) return;
      set({ game: beginDuels(game) });
      get().broadcastIfHost();
    },

    castVote: (cardId) => {
      const { game, room } = get();
      if (!game || !game.currentDuel) return;
      if (room?.mode === 'client') {
        netConn?.sendToHost({ type: 'action', action: 'vote', cardId });
        return;
      }
      get().castVoteAs(localSeat(get()), cardId);
    },

    castVoteAs: (voterId, cardId) => {
      const { game, settings } = get();
      if (!game) return;
      const next = castVote(game, voterId, cardId);
      if (next === game) return;
      if (settings.sound) sfx.vote();
      set({ game: next });
      if (next.phase === 'duelResult' && settings.sound) sfx.win();
      get().broadcastIfHost();
    },

    crowdDraw: () => {
      const { game, settings } = get();
      if (!game) return;
      const next = crowdDraw(game, rng);
      if (next === game) return;
      if (settings.sound) sfx.vote();
      set({ game: next });
      get().broadcastIfHost();
    },

    advanceDuel: () => {
      const { game, settings } = get();
      if (!game) return;
      const before = game.currentDuel;
      const next = advanceDuel(game);
      if (next === game) return;
      if (next.phase === 'roundEnd' && settings.sound) sfx.round();
      set({ game: next });
      // Bot banter: a bot's card just won the duel.
      if (next.phase === 'roundEnd' && next.roundWinnerId !== null) {
        const winner = next.players[next.roundWinnerId];
        if (winner && !winner.isHuman && before?.winnerCardId) {
          get().botBanter('roundWin', winner.id);
        }
      } else if (next.phase === 'duel' && before?.winnerCardId) {
        const winnerCard = before.winnerCardId;
        const owner = next.players.find((p) => p.id === (before.a.cardId === winnerCard ? before.a.ownerId : before.b.ownerId));
        if (owner && !owner.isHuman && Math.random() < 0.35) {
          get().botBanter('duelWin', owner.id);
        }
      }
      get().broadcastIfHost();
      recordGameOver(get, set);
    },

    nextRound: () => {
      const { game } = get();
      if (!game) return;
      const next = nextRound(game);
      if (next === game) return;
      set({ game: next });
      get().broadcastIfHost();
      recordGameOver(get, set);
    },

    beginFinalDuel: () => {
      const { game } = get();
      if (!game) return;
      set({ game: beginFinalDuel(game, rng) });
      get().broadcastIfHost();
    },

    rematch: () => {
      const { game, settings } = get();
      if (!game) return;
      get().startGame(game.playerCount, game.difficulty);
      void settings;
    },

    toSetup: () => {
      if (get().room) {
        get().leaveRoom();
        return;
      }
      set({ game: null, humanPlayed: [], chat: [], chatSeq: 0, turnDeadline: null });
    },

    setSettings: (patch) => {
      const settings = { ...get().settings, ...patch };
      saveSettings(settings);
      set({ settings });
    },

    setUi: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),

    selectCard: (id) => set((s) => ({ ui: { ...s.ui, selectedCardId: id } })),

    /* ---------------- chat ---------------- */

    sendChat: (text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const { room, game } = get();
      const seat = localSeat(get());
      const name = room ? room.myName : game?.players[seat]?.name ?? 'You';
      const message: ChatMessage = {
        id: get().chatSeq,
        senderId: seat,
        senderName: name,
        text: trimmed.slice(0, 500),
        at: Date.now(),
        kind: 'chat',
      };
      if (room?.mode === 'client') {
        // The host adds it (and mirrors it to the log) and broadcasts it back.
        netConn?.sendToHost({ type: 'chat', message });
        return;
      }
      get().addChatMessage(
        { senderId: seat, senderName: name, text: message.text, kind: 'chat', at: message.at },
        {},
      );
      if (room?.mode === 'host') {
        netConn?.broadcast({ type: 'chat', message });
        broadcastState();
      }
    },

    addChatMessage: (msg, opts = {}) => {
      const { remote = false, mirrorLog = true } = opts;
      const { game, chat, chatSeq } = get();
      // A message id that is already in the list is a re-delivery (the host
      // broadcasts a chat message AND the state that contains it) — skip it.
      if (msg.id !== undefined && chat.some((m) => m.id === msg.id)) return;
      const message: ChatMessage = {
        id: msg.id ?? chatSeq,
        senderId: msg.senderId ?? null,
        senderName: msg.senderName,
        text: msg.text,
        at: msg.at ?? Date.now(),
        kind: msg.kind,
      };
      const nextChat = [...chat, message].slice(-100);
      let nextGame = game;
      if (mirrorLog && !remote && game) {
        nextGame = logChat(game, message.senderName, message.text);
      }
      set({
        chat: nextChat,
        chatSeq: msg.id !== undefined ? Math.max(chatSeq, msg.id + 1) : chatSeq + 1,
        game: nextGame ?? game,
      });
    },

    botBanter: (kind, botId) => {
      const { game, room } = get();
      if (room || !game) return; // bot mode only
      const now = Date.now();
      if (now - lastBanterAt < 4000) return;
      lastBanterAt = now;
      const bot = game.players[botId];
      if (!bot) return;
      get().addChatMessage({
        senderId: botId,
        senderName: bot.name,
        text: pickBanter(kind, rng),
        kind: 'bot',
      });
    },

    setChatSize: (size) => {
      saveChatSize(size);
      set({ chatSize: size });
    },

    /* ---------------- turn timer ---------------- */

    setTurnDeadline: (ms) => {
      set({ turnDeadline: ms });
      get().broadcastIfHost();
    },

    expireTurn: () => {
      const { game, room } = get();
      if (!game) return;
      if (game.phase === 'play' && game.currentTurn !== null) {
        const id = game.currentTurn;
        const p = game.players[id];
        if (!p) return;
        if (room?.mode === 'host') {
          if (p.away) get().autoPlayPlayer(id);
          else get().kickPlayerAction(id, 'idle');
        } else {
          // Solo: never kick the human — auto-play so the game continues.
          get().autoPlayPlayer(id);
        }
        return;
      }
      if ((game.phase === 'duel' || game.phase === 'finalDuel') && game.currentDuel) {
        const duel = game.currentDuel;
        const pending = duel.panel.filter(
          (v) => !duel.votes.some((vv) => vv.voterId === v && !vv.speaker),
        );
        for (const voterId of pending) get().autoVotePlayer(voterId);
      }
    },

    autoPlayPlayer: (playerId) => {
      const { game } = get();
      if (!game) return;
      const next = autoPlayTurn(game, playerId, rng);
      if (next === game) return;
      set({ game: next });
      get().broadcastIfHost();
    },

    autoVotePlayer: (voterId) => {
      const { game } = get();
      if (!game) return;
      const next = autoVote(game, voterId, rng);
      if (next === game) return;
      set({ game: next });
      get().broadcastIfHost();
    },

    kickPlayerAction: (playerId, reason) => {
      const { game } = get();
      if (!game) return;
      const next = kickPlayer(game, playerId, reason);
      if (next === game) return;
      const name = game.players[playerId]?.name ?? `Player ${playerId + 1}`;
      set({ game: next });
      get().addChatMessage(
        {
          senderId: null,
          senderName: 'System',
          text:
            reason === 'idle'
              ? `${name} was kicked for being idle.`
              : reason === 'vote'
                ? `${name} was kicked by vote.`
                : `${name} disconnected.`,
          kind: 'system',
        },
        { mirrorLog: false },
      );
      get().broadcastIfHost();
    },

    /* ---------------- multiplayer ---------------- */

    createRoom: async (name, teamMode) => {
      const code = generateRoomCode();
      const lobby: LobbyState = {
        code,
        players: [{ peerId: 'host', seat: 0, name }],
        teamPicks: teamMode ? [null] : [],
        teamMode,
        pickTurn: teamMode ? 0 : null,
        started: false,
      };
      set({
        room: {
          mode: 'host',
          code,
          mySeat: 0,
          myName: name,
          lobby,
          connected: false,
          hostLeft: false,
          error: null,
          kickVote: null,
          kickCooldowns: {},
        },
      });
      try {
        const conn = await createHostConnection(code, hostHandlers);
        netConn = conn;
        setRoom({ connected: true });
        return code;
      } catch (e) {
        setRoom({ error: e instanceof Error ? e.message : 'Could not create the room.' });
        return null;
      }
    },

    joinRoom: async (code, name) => {
      const clean = code.toUpperCase();
      set({
        room: {
          mode: 'client',
          code: clean,
          mySeat: -1,
          myName: name,
          lobby: {
            code: clean,
            players: [],
            teamPicks: [],
            teamMode: false,
            pickTurn: null,
            started: false,
          },
          connected: false,
          hostLeft: false,
          error: null,
          kickVote: null,
          kickCooldowns: {},
        },
      });
      try {
        const conn = await createClientConnection(clean, name, clientHandlers);
        netConn = conn;
        myPeerId = conn.peerId;
        setRoom({ connected: true });
        // If no lobby arrives in 10s, the host never answered.
        joinTimer = setTimeout(() => {
          const { room } = get();
          if (room?.mode === 'client' && room.lobby.players.length === 0) {
            setRoom({ error: 'No answer from the host. Check the code and try again.' });
          }
        }, 10000);
        return true;
      } catch (e) {
        setRoom({ error: e instanceof Error ? e.message : 'Could not join the room.' });
        return false;
      }
    },

    leaveRoom: () => {
      if (netConn) {
        try {
          if (get().room?.mode === 'client') {
            netConn.sendToHost({ type: 'action', action: 'leave' });
          } else {
            netConn.broadcast({ type: 'hostLeft' });
          }
        } catch {
          // Connection already gone.
        }
        netConn.close();
        netConn = null;
      }
      if (joinTimer) clearTimeout(joinTimer);
      set({ game: null, humanPlayed: [], chat: [], chatSeq: 0, turnDeadline: null, room: null });
    },

    lobbyPickTeam: (teamId) => {
      const { room } = get();
      if (!room) return;
      if (room.mode === 'client') {
        netConn?.sendToHost({ type: 'action', action: 'teamPick', teamId });
        return;
      }
      // Host picks locally.
      const picks = pickTeam(room.lobby.teamPicks, room.mySeat, teamId);
      if (!picks) return;
      const lobby: LobbyState = { ...room.lobby, teamPicks: picks };
      lobby.pickTurn = picks.indexOf(null) === -1 ? null : picks.indexOf(null);
      setRoom({ lobby });
      broadcastLobby();
    },

    startLobbyGame: () => {
      const { room, settings } = get();
      if (!room || room.mode !== 'host') return;
      const players = room.lobby.players;
      if (players.length < 2) return;
      if (room.lobby.teamMode && room.lobby.teamPicks.some((p) => p === null)) return;
      const gameId = Date.now();
      let game = createGame(
        players.length,
        settings.difficulty,
        rng,
        gameId,
        room.lobby.teamMode ? { teamPicks: room.lobby.teamPicks } : undefined,
      );
      game = {
        ...game,
        players: game.players.map((p, i) => ({
          ...p,
          name: players[i]?.name ?? p.name,
          isHuman: true,
        })),
      };
      const lobby: LobbyState = { ...room.lobby, started: true };
      set({ game, chat: [], chatSeq: 0, turnDeadline: null, room: { ...room, lobby } });
      get().addChatMessage(
        { senderId: null, senderName: 'System', text: 'Game started — good luck!', kind: 'system' },
        { mirrorLog: false },
      );
      netConn?.broadcast({ type: 'start', lobby });
      broadcastState();
      sfx.init();
    },

    requestKickVote: (targetId) => {
      const { room } = get();
      if (!room) return;
      if (room.mode === 'client') {
        netConn?.sendToHost({ type: 'action', action: 'kickVoteStart', targetId });
        return;
      }
      hostStartKickVote(room.mySeat, targetId);
    },

    castKickVoteAction: (yes) => {
      const { room } = get();
      if (!room) return;
      if (room.mode === 'client') {
        netConn?.sendToHost({ type: 'action', action: 'kickVoteCast', yes });
        return;
      }
      hostCastKickVote(room.mySeat, yes);
    },

    resolveKickVote: () => {
      const { room, game } = get();
      if (!room || room.mode !== 'host' || !room.kickVote || !game) return;
      const vote = room.kickVote;
      const targetName = game.players[vote.targetId]?.name ?? `Player ${vote.targetId + 1}`;
      if (kickVotePassed(vote, game.playerCount)) {
        get().kickPlayerAction(vote.targetId, 'vote');
        setRoom({ kickVote: null });
        netConn?.broadcast({ type: 'kickVote', vote: null });
      } else {
        const cooldowns = { ...room.kickCooldowns, [vote.targetId]: Date.now() + KICK_COOLDOWN_MS };
        setRoom({ kickVote: null, kickCooldowns: cooldowns });
        get().addChatMessage(
          { senderId: null, senderName: 'System', text: `The vote to kick ${targetName} failed.`, kind: 'system' },
          { mirrorLog: true },
        );
        netConn?.broadcast({ type: 'kickVote', vote: null });
        broadcastState();
      }
    },

    broadcastIfHost: () => {
      broadcastState();
    },
  };
});

/* ------------------------------------------------------------------ */
/* bot helpers (used by the scheduler in page.tsx)                     */
/* ------------------------------------------------------------------ */

export function botPlayCard(game: GameState): string | null {
  const p = game.players[game.currentTurn ?? -1];
  if (!p || p.isHuman || p.hand.length === 0) return null;
  return botChooseCard(p.hand, game.round, rng);
}

export function botVote(game: GameState, voterId: number): string | null {
  const duel = game.currentDuel;
  if (!duel || duel.winnerCardId || duel.crowd) return null;
  return botChooseVote(duel, game.difficulty, game, rng);
}

/** Display name of the local player (for chat messages and the UI). */
export function localPlayerName(s: { room: RoomState | null; game: GameState | null }): string {
  if (s.room) return s.room.myName;
  return s.game?.players[0]?.name ?? 'You';
}

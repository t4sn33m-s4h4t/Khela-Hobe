/**
 * Khela Hobe — PeerJS connection wiring.
 *
 * Thin wrapper around the PeerJS client (free public PeerServer cloud at
 * 0.peerjs.com). PeerJS is dynamically imported so the module never touches
 * the network (or `window`) until a room is actually created or joined, and
 * so the initial bundle stays small. All game logic lives in the store —
 * this file only moves JSON messages between peers.
 */

import { hostPeerId, decodeMessage, type LobbyState, type NetMessage } from './net';
import type { GameState } from './engine';
import type { ChatMessage } from './chat';
import type { KickVoteState } from './kick';

export interface NetHandlers {
  onLobby(lobby: LobbyState): void;
  onState(game: GameState, turnDeadline: number | null, chat: ChatMessage[]): void;
  onChat(message: ChatMessage): void;
  onKickVote(vote: KickVoteState | null): void;
  onHostLeft(): void;
  /** an action message from a client (host only) */
  onAction(peerId: string, msg: Extract<NetMessage, { type: 'action' }>): void;
  onPlayerJoined(peerId: string, name: string): void;
  onPlayerLeft(peerId: string): void;
  onError(message: string): void;
}

export interface NetConnection {
  /** this peer's own id */
  peerId: string;
  sendToHost(msg: NetMessage): void;
  sendTo(peerId: string, msg: NetMessage): void;
  broadcast(msg: NetMessage): void;
  close(): void;
}

// PeerJS has no default export typing that plays nicely with a dynamic
// import, so the peer/connection objects are typed loosely here.
type AnyPeer = {
  id: string;
  on(event: string, fn: (...args: never[]) => void): void;
  connect(id: string): AnyConn;
  destroy(): void;
};
type AnyConn = {
  peer: string;
  open: boolean;
  on(event: string, fn: (...args: never[]) => void): void;
  send(data: unknown): void;
  close(): void;
};

async function loadPeer(): Promise<new (id?: string) => AnyPeer> {
  const mod = await import('peerjs');
  // peerjs ships a named `Peer` export (and a default in some builds).
  const PeerCtor =
    (mod as unknown as { Peer?: new (id?: string) => AnyPeer }).Peer ??
    (mod as unknown as { default?: new (id?: string) => AnyPeer }).default;
  if (!PeerCtor) throw new Error('PeerJS failed to load');
  return PeerCtor;
}

function wireConn(
  conn: AnyConn,
  handlers: NetHandlers,
  isHost: boolean,
): void {
  conn.on('data', (raw: unknown) => {
    const msg = decodeMessage(raw);
    if (!msg) return;
    if (msg.type === 'action') {
      if (isHost) handlers.onAction(conn.peer, msg);
      return;
    }
    switch (msg.type) {
      case 'lobby':
        handlers.onLobby(msg.lobby);
        break;
      case 'state':
        handlers.onState(msg.game, msg.turnDeadline, msg.chat);
        break;
      case 'chat':
        handlers.onChat(msg.message);
        break;
      case 'kickVote':
        handlers.onKickVote(msg.vote);
        break;
      case 'hostLeft':
        handlers.onHostLeft();
        break;
      case 'hello':
        if (isHost) handlers.onPlayerJoined(conn.peer, msg.name);
        break;
      default:
        break;
    }
  });
  conn.on('close', () => {
    if (isHost) handlers.onPlayerLeft(conn.peer);
    else handlers.onHostLeft();
  });
  conn.on('error', () => {
    // A failed connection is treated as a leave; the host cleans up.
    if (isHost) handlers.onPlayerLeft(conn.peer);
  });
}

/**
 * Host a room. Resolves once the host peer is registered with the cloud
 * (its id is free). Rejects if the id is taken or the cloud is unreachable.
 */
export async function createHostConnection(
  code: string,
  handlers: NetHandlers,
): Promise<NetConnection> {
  const PeerCtor = await loadPeer();
  const peer = new PeerCtor(hostPeerId(code));
  const conns = new Map<string, AnyConn>();

  const conn: NetConnection = {
    peerId: hostPeerId(code),
    sendToHost: () => {},
    sendTo(peerId, msg) {
      conns.get(peerId)?.send(msg);
    },
    broadcast(msg) {
      for (const c of conns.values()) {
        if (c.open) c.send(msg);
      }
    },
    close() {
      for (const c of conns.values()) c.close();
      conns.clear();
      peer.destroy();
    },
  };

  peer.on('connection', (c: AnyConn) => {
    c.on('open', () => {
      conns.set(c.peer, c);
      wireConn(c, handlers, true);
    });
  });

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Could not reach the PeerJS cloud. Check your connection and try again.')), 15000);
    peer.on('open', () => {
      clearTimeout(timeout);
      resolve();
    });
    peer.on('error', (err: { type?: string }) => {
      clearTimeout(timeout);
      if (err?.type === 'unavailable-id') {
        reject(new Error('Room code is already in use — please try creating a new room.'));
      } else {
        reject(new Error('Could not reach the PeerJS cloud. Check your connection and try again.'));
      }
    });
  });

  return conn;
}

/**
 * Join a room. Resolves with the connection once the data channel to the
 * host is open and the hello message is sent. Rejects when the room does
 * not exist (peer-unavailable) or the cloud is unreachable.
 */
export async function createClientConnection(
  code: string,
  name: string,
  handlers: NetHandlers,
): Promise<NetConnection> {
  const PeerCtor = await loadPeer();
  const peer = new PeerCtor();
  let hostConn: AnyConn | null = null;

  const conn: NetConnection = {
    peerId: '',
    sendToHost(msg) {
      if (hostConn?.open) hostConn.send(msg);
    },
    sendTo: () => {},
    broadcast: () => {},
    close() {
      hostConn?.close();
      hostConn = null;
      peer.destroy();
    },
  };

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out reaching the room. The host may be offline.')), 15000);
    peer.on('open', (id: string) => {
      conn.peerId = id;
      hostConn = peer.connect(hostPeerId(code));
      hostConn.on('open', () => {
        clearTimeout(timeout);
        wireConn(hostConn!, handlers, false);
        hostConn!.send({ type: 'hello', peerId: id, name });
        resolve();
      });
      hostConn.on('error', (err: { type?: string }) => {
        clearTimeout(timeout);
        if (err?.type === 'peer-unavailable') {
          reject(new Error('Room not found — check the code and try again.'));
        } else {
          reject(new Error('Could not connect to the host.'));
        }
      });
    });
    peer.on('error', (err: { type?: string }) => {
      clearTimeout(timeout);
      if (err?.type === 'peer-unavailable') {
        reject(new Error('Room not found — check the code and try again.'));
      } else {
        reject(new Error('Could not reach the PeerJS cloud. Check your connection and try again.'));
      }
    });
  });

  return conn;
}

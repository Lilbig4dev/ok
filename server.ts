import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  ChatMode,
  ClientToServerMessage,
  MediaState,
  ServerToClientMessage,
} from './src/types/protocol.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = IS_PROD ? Number(process.env.PORT || 3000) : 3000;

const INTEREST_PRIORITY_WINDOW_MS = 2500;
const MAX_CHAT_LENGTH = 1000;
const MAX_INTERESTS = 10;
const MAX_INTEREST_LENGTH = 24;
const RATE_WINDOW_MS = 5000;
const RATE_MAX_MESSAGES = 20;

interface PeerSession {
  id: string;
  ws: WebSocket;
  isAlive: boolean;
  status: 'idle' | 'waiting' | 'matched';
  mode: ChatMode;
  interests: string[];
  allowGeneralFallback: boolean;
  joinedQueueAt: number;
  roomId: string | null;
  media: MediaState;
  lastPartnerId: string | null;
  msgTimestamps: number[];
}

interface Room {
  id: string;
  mode: ChatMode;
  callerId: string;
  calleeId: string;
  sharedInterests: string[];
  createdAt: number;
}

const peers = new Map<string, PeerSession>();
const rooms = new Map<string, Room>();

function normalizeInterests(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const tag = item
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .slice(0, MAX_INTEREST_LENGTH)
      .trim();
    if (tag.length > 0 && !seen.has(tag)) {
      seen.add(tag);
      cleaned.push(tag);
      if (cleaned.length >= MAX_INTERESTS) break;
    }
  }
  return cleaned;
}

function send(ws: WebSocket, payload: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastStats(): void {
  const payload: ServerToClientMessage = {
    type: 'stats:online',
    onlineCount: peers.size,
    activeChats: rooms.size,
  };
  const encoded = JSON.stringify(payload);
  for (const peer of peers.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(encoded);
    }
  }
}

function getPartner(room: Room, selfId: string): PeerSession | undefined {
  const partnerId = room.callerId === selfId ? room.calleeId : room.callerId;
  return peers.get(partnerId);
}

function closeRoom(roomId: string, initiatorId: string, reason: 'disconnected' | 'skipped'): void {
  const room = rooms.get(roomId);
  if (!room) return;
  rooms.delete(roomId);

  const partner = getPartner(room, initiatorId);
  const initiator = peers.get(initiatorId);

  if (initiator && initiator.roomId === roomId) {
    initiator.roomId = null;
    if (initiator.status === 'matched') {
      initiator.status = 'idle';
    }
  }

  if (partner && partner.roomId === roomId) {
    partner.roomId = null;
    partner.status = 'idle';
    send(partner.ws, {
      type: 'partner:left',
      roomId,
      reason,
    });
  }

  broadcastStats();
}

function findSharedInterests(a: string[], b: string[]): string[] {
  if (a.length === 0 || b.length === 0) return [];
  const setB = new Set(b);
  return a.filter((tag) => setB.has(tag));
}

function tryMatchPeer(peer: PeerSession, allowFallbackNow: boolean): boolean {
  if (peer.status !== 'waiting') return false;

  const now = Date.now();
  const candidates: PeerSession[] = [];

  for (const candidate of peers.values()) {
    if (candidate.id === peer.id) continue;
    if (candidate.status !== 'waiting') continue;
    if (candidate.mode !== peer.mode) continue;
    if (candidate.ws.readyState !== WebSocket.OPEN) continue;
    candidates.push(candidate);
  }

  if (candidates.length === 0) return false;

  // Sort FIFO by queue join time
  candidates.sort((a, b) => a.joinedQueueAt - b.joinedQueueAt);

  let bestMatch: { candidate: PeerSession; shared: string[] } | null = null;

  // Pass 1: Look for shared-interest match (preferring someone other than immediate lastPartnerId)
  if (peer.interests.length > 0) {
    for (const candidate of candidates) {
      const shared = findSharedInterests(peer.interests, candidate.interests);
      if (shared.length > 0) {
        if (!bestMatch || (bestMatch.candidate.id === peer.lastPartnerId && candidate.id !== peer.lastPartnerId)) {
          bestMatch = { candidate, shared };
          if (candidate.id !== peer.lastPartnerId) break;
        }
      }
    }
  }

  // Pass 2: General pool match if allowed
  if (!bestMatch) {
    const peerReadyForGeneral =
      peer.interests.length === 0 ||
      (peer.allowGeneralFallback &&
        (allowFallbackNow || now - peer.joinedQueueAt >= INTEREST_PRIORITY_WINDOW_MS));

    if (peerReadyForGeneral) {
      for (const candidate of candidates) {
        const candidateReadyForGeneral =
          candidate.interests.length === 0 ||
          (candidate.allowGeneralFallback && now - candidate.joinedQueueAt >= INTEREST_PRIORITY_WINDOW_MS);

        // Allow immediate match when neither specified interests, or fallback window elapsed
        if (candidateReadyForGeneral || (peer.interests.length === 0 && candidate.interests.length === 0)) {
          if (!bestMatch || (bestMatch.candidate.id === peer.lastPartnerId && candidate.id !== peer.lastPartnerId)) {
            bestMatch = { candidate, shared: [] };
            if (candidate.id !== peer.lastPartnerId) break;
          }
        }
      }
    }
  }

  if (!bestMatch) return false;

  const partner = bestMatch.candidate;
  const roomId = crypto.randomUUID();
  const room: Room = {
    id: roomId,
    mode: peer.mode,
    callerId: peer.id,
    calleeId: partner.id,
    sharedInterests: bestMatch.shared,
    createdAt: now,
  };

  rooms.set(roomId, room);

  peer.status = 'matched';
  peer.roomId = roomId;
  peer.lastPartnerId = partner.id;

  partner.status = 'matched';
  partner.roomId = roomId;
  partner.lastPartnerId = peer.id;

  send(peer.ws, {
    type: 'match:found',
    roomId,
    role: 'caller',
    mode: room.mode,
    sharedInterests: room.sharedInterests,
    partnerMedia: partner.media,
  });

  send(partner.ws, {
    type: 'match:found',
    roomId,
    role: 'callee',
    mode: room.mode,
    sharedInterests: room.sharedInterests,
    partnerMedia: peer.media,
  });

  broadcastStats();
  return true;
}

function enqueuePeer(
  peer: PeerSession,
  mode: ChatMode,
  interests: string[],
  allowGeneralFallback: boolean,
  media: MediaState,
): void {
  if (peer.roomId) {
    closeRoom(peer.roomId, peer.id, 'skipped');
  }

  peer.mode = mode;
  peer.interests = interests;
  peer.allowGeneralFallback = allowGeneralFallback;
  peer.media = {
    videoEnabled: Boolean(media?.videoEnabled),
    audioEnabled: Boolean(media?.audioEnabled),
  };
  peer.status = 'waiting';
  peer.joinedQueueAt = Date.now();

  const matched = tryMatchPeer(peer, false);
  if (!matched) {
    send(peer.ws, {
      type: 'queue:waiting',
      mode: peer.mode,
      interests: peer.interests,
      waitingSince: peer.joinedQueueAt,
    });
  }
}

function handleMessage(peer: PeerSession, rawData: string): void {
  let msg: ClientToServerMessage;
  try {
    msg = JSON.parse(rawData) as ClientToServerMessage;
  } catch {
    send(peer.ws, { type: 'error', message: 'Invalid message format.' });
    return;
  }

  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    return;
  }

  switch (msg.type) {
    case 'ping': {
      peer.isAlive = true;
      break;
    }

    case 'queue:join': {
      const mode: ChatMode = msg.mode === 'text' ? 'text' : 'video';
      const interests = normalizeInterests(msg.interests);
      const allowGeneralFallback = msg.allowGeneralFallback !== false;
      const media: MediaState = {
        videoEnabled: mode === 'video' ? Boolean(msg.media?.videoEnabled) : false,
        audioEnabled: mode === 'video' ? Boolean(msg.media?.audioEnabled) : false,
        screenSharing: mode === 'video' ? Boolean(msg.media?.screenSharing) : false,
      };
      enqueuePeer(peer, mode, interests, allowGeneralFallback, media);
      break;
    }

    case 'queue:leave': {
      if (peer.status === 'waiting') {
        peer.status = 'idle';
      }
      if (peer.roomId) {
        closeRoom(peer.roomId, peer.id, 'skipped');
      }
      break;
    }

    case 'room:leave': {
      if (peer.roomId && peer.roomId === msg.roomId) {
        closeRoom(peer.roomId, peer.id, 'skipped');
      } else if (peer.roomId) {
        closeRoom(peer.roomId, peer.id, 'skipped');
      }
      if (msg.requeue) {
        enqueuePeer(peer, peer.mode, peer.interests, peer.allowGeneralFallback, peer.media);
      } else {
        peer.status = 'idle';
      }
      break;
    }

    case 'chat:send': {
      if (!peer.roomId || peer.roomId !== msg.roomId) return;
      const room = rooms.get(peer.roomId);
      if (!room) return;

      if (typeof msg.text !== 'string') return;
      const cleaned = msg.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
      if (!cleaned || cleaned.length > MAX_CHAT_LENGTH) return;

      // Per-socket sliding-window rate limit
      const now = Date.now();
      peer.msgTimestamps = peer.msgTimestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (peer.msgTimestamps.length >= RATE_MAX_MESSAGES) {
        send(peer.ws, { type: 'error', message: 'Sending messages too quickly. Please slow down.' });
        return;
      }
      peer.msgTimestamps.push(now);

      const messageId = crypto.randomUUID();
      const clientMsgId = typeof msg.clientMsgId === 'string' ? msg.clientMsgId.slice(0, 64) : undefined;

      // Echo confirmed message to sender
      send(peer.ws, {
        type: 'chat:message',
        id: messageId,
        clientMsgId,
        roomId: room.id,
        sender: 'you',
        text: cleaned,
        timestamp: now,
      });

      // Relay to partner
      const partner = getPartner(room, peer.id);
      if (partner) {
        send(partner.ws, {
          type: 'chat:message',
          id: messageId,
          roomId: room.id,
          sender: 'stranger',
          text: cleaned,
          timestamp: now,
        });
      }
      break;
    }

    case 'typing:state': {
      if (!peer.roomId || peer.roomId !== msg.roomId) return;
      const room = rooms.get(peer.roomId);
      if (!room) return;
      const partner = getPartner(room, peer.id);
      if (partner) {
        send(partner.ws, {
          type: 'typing:update',
          roomId: room.id,
          isTyping: Boolean(msg.isTyping),
        });
      }
      break;
    }

    case 'media:state': {
      const nextMedia: MediaState = {
        videoEnabled: Boolean(msg.media?.videoEnabled),
        audioEnabled: Boolean(msg.media?.audioEnabled),
        screenSharing: Boolean(msg.media?.screenSharing),
      };
      peer.media = nextMedia;
      if (!peer.roomId || peer.roomId !== msg.roomId) return;
      const room = rooms.get(peer.roomId);
      if (!room) return;
      const partner = getPartner(room, peer.id);
      if (partner) {
        send(partner.ws, {
          type: 'media:update',
          roomId: room.id,
          media: nextMedia,
        });
      }
      break;
    }

    case 'webrtc:signal': {
      if (!peer.roomId || peer.roomId !== msg.roomId) return;
      const room = rooms.get(peer.roomId);
      if (!room) return;
      if (
        msg.signalType !== 'offer' &&
        msg.signalType !== 'answer' &&
        msg.signalType !== 'ice-candidate'
      ) {
        return;
      }
      const partner = getPartner(room, peer.id);
      if (partner) {
        send(partner.ws, {
          type: 'webrtc:signal',
          roomId: room.id,
          signalType: msg.signalType,
          payload: msg.payload,
        });
      }
      break;
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    let waitingVideo = 0;
    let waitingText = 0;
    for (const peer of peers.values()) {
      if (peer.status === 'waiting') {
        if (peer.mode === 'video') waitingVideo++;
        else waitingText++;
      }
    }
    res.json({
      ok: true,
      onlineUsers: peers.size,
      waitingVideo,
      waitingText,
      activeRooms: rooms.size,
    });
  });

  const server = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    const peerId = crypto.randomUUID();
    const peer: PeerSession = {
      id: peerId,
      ws,
      isAlive: true,
      status: 'idle',
      mode: 'video',
      interests: [],
      allowGeneralFallback: true,
      joinedQueueAt: 0,
      roomId: null,
      media: { videoEnabled: false, audioEnabled: false },
      lastPartnerId: null,
      msgTimestamps: [],
    };

    peers.set(peerId, peer);

    send(ws, {
      type: 'session:ready',
      peerId,
      onlineCount: peers.size,
      activeChats: rooms.size,
    });
    broadcastStats();

    ws.on('pong', () => {
      peer.isAlive = true;
    });

    ws.on('message', (data) => {
      handleMessage(peer, data.toString());
    });

    ws.on('close', () => {
      if (peer.roomId) {
        closeRoom(peer.roomId, peer.id, 'disconnected');
      }
      peers.delete(peerId);
      broadcastStats();
    });

    ws.on('error', () => {
      if (peer.roomId) {
        closeRoom(peer.roomId, peer.id, 'disconnected');
      }
      peers.delete(peerId);
      broadcastStats();
    });
  });

  // Periodic fallback matching sweep for peers whose interest-priority window expired
  const queueSweepInterval = setInterval(() => {
    for (const peer of peers.values()) {
      if (peer.status === 'waiting') {
        tryMatchPeer(peer, false);
      }
    }
  }, 1000);

  // Heartbeat to evict stale connections cleanly
  const heartbeatInterval = setInterval(() => {
    for (const peer of peers.values()) {
      if (!peer.isAlive) {
        if (peer.roomId) {
          closeRoom(peer.roomId, peer.id, 'disconnected');
        }
        peers.delete(peer.id);
        peer.ws.terminate();
        broadcastStats();
        continue;
      }
      peer.isAlive = false;
      if (peer.ws.readyState === WebSocket.OPEN) {
        peer.ws.ping();
      }
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(queueSweepInterval);
    clearInterval(heartbeatInterval);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenOmegle server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

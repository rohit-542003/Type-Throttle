import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CarConfig,
  ClientMessage,
  DEFAULT_CAR,
  DISTANCE_INFO,
  DistanceMode,
  LeaderboardEntry,
  POWERUP_INFO,
  PlayerPublicState,
  PowerUpType,
  RaceEventNotice,
  RoomState,
  ServerMessage,
  TrackId,
  VALID_CHASSIS,
  VALID_DISTANCES,
  VALID_FINISHES,
  VALID_FLAMES,
  VALID_POWERUPS,
  VALID_RIMS,
  VALID_SPOILERS,
  VALID_STRIPES,
  VALID_TRACKS,
} from './src/shared/types.ts';
import { generateRaceWords } from './src/shared/words.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const LEADERBOARD_FILE = path.resolve(DATA_DIR, 'leaderboard.json');
const MAX_LEADERBOARD_ENTRIES = 100;
const MAX_PLAYERS_PER_ROOM = 4;
const TICK_INTERVAL_MS = 67; // ~15 Hz server broadcast

interface InternalClient {
  id: string;
  ws: WebSocket;
  name: string;
  car: CarConfig;
  roomCode: string | null;
  msgWindowStart: number;
  msgCount: number;
}

interface InternalPlayer extends PlayerPublicState {
  baseBotWpm?: number;
  nextBotTickBias?: number;
  recordedLeaderboard?: boolean;
}

interface InternalRoom {
  code: string;
  isSolo: boolean;
  track: TrackId;
  distanceMode: DistanceMode;
  phase: RoomState['phase'];
  countdownEndsAt: number | null;
  raceStartedAt: number | null;
  words: string[];
  players: Map<string, InternalPlayer>;
  createdAt: number;
  lastActivityAt: number;
  dirty: boolean;
}

const clients = new Map<string, InternalClient>();
const rooms = new Map<string, InternalRoom>();
let leaderboard: LeaderboardEntry[] = [];

const BOT_PRESETS: Array<{ name: string; wpm: number; car: CarConfig }> = [
  {
    name: 'Apex Pacer',
    wpm: 58,
    car: {
      chassis: 'gt',
      paintHex: '#0E7FD9',
      paintFinish: 'metallic',
      stripe: 'center',
      stripeHex: '#F8FAFC',
      spoiler: 'gt',
      rimFinish: 'silver',
      flameColor: 'cyan',
      number: '14',
    },
  },
  {
    name: 'Slipstream Pacer',
    wpm: 76,
    car: {
      chassis: 'hyper',
      paintHex: '#E58E12',
      paintFinish: 'pearl',
      stripe: 'side',
      stripeHex: '#111827',
      spoiler: 'aero',
      rimFinish: 'gunmetal',
      flameColor: 'amber',
      number: '22',
    },
  },
  {
    name: 'Redline Pacer',
    wpm: 94,
    car: {
      chassis: 'formula',
      paintHex: '#136B4B',
      paintFinish: 'metallic',
      stripe: 'offset',
      stripeHex: '#EAB308',
      spoiler: 'aero',
      rimFinish: 'gold',
      flameColor: 'emerald',
      number: '88',
    },
  },
];

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Driver';
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 18);
  return cleaned.length >= 2 ? cleaned : 'Driver';
}

function sanitizeHex(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw.toUpperCase();
  }
  return fallback;
}

function sanitizeCarConfig(raw: unknown): CarConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CAR };
  const input = raw as Record<string, unknown>;
  const rawNum = typeof input.number === 'string' ? input.number.replace(/\D/g, '').slice(0, 2) : '07';
  const num = rawNum.padStart(2, '0');
  return {
    chassis: VALID_CHASSIS.includes(input.chassis as CarConfig['chassis'])
      ? (input.chassis as CarConfig['chassis'])
      : DEFAULT_CAR.chassis,
    paintHex: sanitizeHex(input.paintHex, DEFAULT_CAR.paintHex),
    paintFinish: VALID_FINISHES.includes(input.paintFinish as CarConfig['paintFinish'])
      ? (input.paintFinish as CarConfig['paintFinish'])
      : DEFAULT_CAR.paintFinish,
    stripe: VALID_STRIPES.includes(input.stripe as CarConfig['stripe'])
      ? (input.stripe as CarConfig['stripe'])
      : DEFAULT_CAR.stripe,
    stripeHex: sanitizeHex(input.stripeHex, DEFAULT_CAR.stripeHex),
    spoiler: VALID_SPOILERS.includes(input.spoiler as CarConfig['spoiler'])
      ? (input.spoiler as CarConfig['spoiler'])
      : DEFAULT_CAR.spoiler,
    rimFinish: VALID_RIMS.includes(input.rimFinish as CarConfig['rimFinish'])
      ? (input.rimFinish as CarConfig['rimFinish'])
      : DEFAULT_CAR.rimFinish,
    flameColor: VALID_FLAMES.includes(input.flameColor as CarConfig['flameColor'])
      ? (input.flameColor as CarConfig['flameColor'])
      : DEFAULT_CAR.flameColor,
    number: num === '00' ? '01' : num,
  };
}

function sanitizeTrack(raw: unknown): TrackId {
  return VALID_TRACKS.includes(raw as TrackId) ? (raw as TrackId) : 'coastal';
}

function sanitizeDistance(raw: unknown): DistanceMode {
  return VALID_DISTANCES.includes(raw as DistanceMode) ? (raw as DistanceMode) : 450;
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return 'R' + crypto.randomInt(100, 999);
}

function loadLeaderboard() {
  try {
    if (!LEADERBOARD_FILE.startsWith(DATA_DIR + path.sep)) return;
    if (fs.existsSync(LEADERBOARD_FILE)) {
      const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        leaderboard = parsed
          .filter(
            (e): e is LeaderboardEntry =>
              e &&
              typeof e.id === 'string' &&
              typeof e.playerName === 'string' &&
              typeof e.wpm === 'number' &&
              typeof e.finishTimeMs === 'number'
          )
          .slice(0, MAX_LEADERBOARD_ENTRIES);
      }
    }
  } catch (err) {
    console.error('Could not load leaderboard file:', err);
    leaderboard = [];
  }
}

function saveLeaderboard() {
  try {
    if (!LEADERBOARD_FILE.startsWith(DATA_DIR + path.sep)) return;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = path.resolve(DATA_DIR, `.leaderboard.${process.pid}.tmp`);
    if (!tmpFile.startsWith(DATA_DIR + path.sep)) return;
    fs.writeFileSync(tmpFile, JSON.stringify(leaderboard, null, 2), 'utf-8');
    fs.renameSync(tmpFile, LEADERBOARD_FILE);
  } catch (err) {
    console.error('Could not persist leaderboard file:', err);
  }
}

function recordLeaderboardEntry(entry: LeaderboardEntry) {
  leaderboard.push(entry);
  leaderboard.sort((a, b) => {
    if (b.wpm !== a.wpm) return b.wpm - a.wpm;
    return a.finishTimeMs - b.finishTimeMs;
  });
  if (leaderboard.length > MAX_LEADERBOARD_ENTRIES) {
    leaderboard = leaderboard.slice(0, MAX_LEADERBOARD_ENTRIES);
  }
  saveLeaderboard();
  broadcastAll({ type: 'leaderboard:updated', leaderboard });
}

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastAll(msg: ServerMessage) {
  const payload = JSON.stringify(msg);
  for (const client of clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function broadcastRoom(room: InternalRoom, msg: ServerMessage) {
  const payload = JSON.stringify(msg);
  for (const player of room.players.values()) {
    if (player.isBot) continue;
    const client = clients.get(player.id);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function serializeRoom(room: InternalRoom): RoomState {
  const playersArr = Array.from(room.players.values());
  // Compute live placement
  const sorted = [...playersArr].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.distance - a.distance;
  });
  sorted.forEach((p, idx) => {
    p.placement = idx + 1;
  });

  const publicPlayers: PlayerPublicState[] = playersArr.map((p) => ({
    id: p.id,
    name: p.name,
    isBot: p.isBot,
    isHost: p.isHost,
    ready: p.ready,
    lane: p.lane,
    car: p.car,
    distance: Math.round(p.distance * 100) / 100,
    speedKmh: Math.round(p.speedKmh),
    rpm: Math.round(p.rpm),
    gear: p.gear,
    wpm: Math.round(p.wpm),
    accuracy: Math.round(p.accuracy),
    streak: p.streak,
    wordsTyped: p.wordsTyped,
    finished: p.finished,
    finishTimeMs: p.finishTimeMs,
    placement: p.placement,
    topSpeedKmh: Math.round(p.topSpeedKmh),
    activePowerUp: p.activePowerUp,
    empSlowedUntil: p.empSlowedUntil,
    shieldUntil: p.shieldUntil,
    nitroUntil: p.nitroUntil,
    overdriveUntil: p.overdriveUntil,
  }));

  return {
    code: room.code,
    isSolo: room.isSolo,
    track: room.track,
    distanceMode: room.distanceMode,
    phase: room.phase,
    countdownEndsAt: room.countdownEndsAt,
    raceStartedAt: room.raceStartedAt,
    words: room.words,
    players: publicPlayers,
    serverTime: Date.now(),
  };
}

function getNextFreeLane(room: InternalRoom): number {
  const used = new Set<number>();
  for (const p of room.players.values()) used.add(p.lane);
  for (let i = 0; i < MAX_PLAYERS_PER_ROOM; i++) {
    if (!used.has(i)) return i;
  }
  return 0;
}

function resetPlayerForRace(player: InternalPlayer) {
  player.distance = 0;
  player.speedKmh = 0;
  player.rpm = 1100;
  player.gear = 1;
  player.wpm = 0;
  player.accuracy = 100;
  player.streak = 0;
  player.wordsTyped = 0;
  player.finished = false;
  player.finishTimeMs = null;
  player.topSpeedKmh = 0;
  player.activePowerUp = null;
  player.empSlowedUntil = 0;
  player.shieldUntil = 0;
  player.nitroUntil = 0;
  player.overdriveUntil = 0;
  player.recordedLeaderboard = false;
}

function createPlayerEntry(client: InternalClient, isHost: boolean, lane: number): InternalPlayer {
  return {
    id: client.id,
    name: client.name,
    isBot: false,
    isHost,
    ready: isHost,
    lane,
    car: { ...client.car },
    distance: 0,
    speedKmh: 0,
    rpm: 1100,
    gear: 1,
    wpm: 0,
    accuracy: 100,
    streak: 0,
    wordsTyped: 0,
    finished: false,
    finishTimeMs: null,
    placement: 1,
    topSpeedKmh: 0,
    activePowerUp: null,
    empSlowedUntil: 0,
    shieldUntil: 0,
    nitroUntil: 0,
    overdriveUntil: 0,
    recordedLeaderboard: false,
  };
}

function addBotToRoom(room: InternalRoom): boolean {
  if (room.players.size >= MAX_PLAYERS_PER_ROOM) return false;
  const existingNames = new Set(Array.from(room.players.values()).map((p) => p.name));
  const preset =
    BOT_PRESETS.find((b) => !existingNames.has(b.name)) ||
    BOT_PRESETS[Math.floor(Math.random() * BOT_PRESETS.length)];
  const botId = `bot-${crypto.randomBytes(4).toString('hex')}`;
  const lane = getNextFreeLane(room);
  const bot: InternalPlayer = {
    id: botId,
    name: preset.name,
    isBot: true,
    isHost: false,
    ready: true,
    lane,
    car: { ...preset.car },
    distance: 0,
    speedKmh: 0,
    rpm: 1100,
    gear: 1,
    wpm: 0,
    accuracy: 98,
    streak: 0,
    wordsTyped: 0,
    finished: false,
    finishTimeMs: null,
    placement: room.players.size + 1,
    topSpeedKmh: 0,
    activePowerUp: null,
    empSlowedUntil: 0,
    shieldUntil: 0,
    nitroUntil: 0,
    overdriveUntil: 0,
    baseBotWpm: preset.wpm,
    nextBotTickBias: Math.random() * Math.PI * 2,
  };
  room.players.set(botId, bot);
  room.dirty = true;
  return true;
}

function leaveCurrentRoom(client: InternalClient, notifyLeft = true) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) {
    if (notifyLeft) send(client.ws, { type: 'room:left' });
    return;
  }

  room.players.delete(client.id);
  const humanPlayers = Array.from(room.players.values()).filter((p) => !p.isBot);

  if (humanPlayers.length === 0) {
    rooms.delete(room.code);
  } else {
    if (!humanPlayers.some((p) => p.isHost)) {
      humanPlayers[0].isHost = true;
      humanPlayers[0].ready = true;
    }
    room.lastActivityAt = Date.now();
    room.dirty = true;
    broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
  }

  if (notifyLeft) send(client.ws, { type: 'room:left' });
}

function startRoomCountdown(room: InternalRoom) {
  const wordCount = DISTANCE_INFO[room.distanceMode].wordsCount;
  room.words = generateRaceWords(wordCount);
  for (const player of room.players.values()) {
    resetPlayerForRace(player);
  }
  room.phase = 'countdown';
  room.countdownEndsAt = Date.now() + 3400;
  room.raceStartedAt = null;
  room.lastActivityAt = Date.now();
  room.dirty = true;
  broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
}

function emitRoomNotice(room: InternalRoom, text: string, tone: RaceEventNotice['tone']) {
  broadcastRoom(room, {
    type: 'race:event',
    notice: {
      id: crypto.randomBytes(4).toString('hex'),
      text,
      tone,
      createdAt: Date.now(),
    },
  });
}

function handleMessage(client: InternalClient, raw: string) {
  // Basic per-socket flood guard (max 80 messages / sec)
  const now = Date.now();
  if (now - client.msgWindowStart > 1000) {
    client.msgWindowStart = now;
    client.msgCount = 0;
  }
  client.msgCount += 1;
  if (client.msgCount > 80) return;

  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw) as ClientMessage;
  } catch {
    return;
  }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

  switch (msg.type) {
    case 'hello': {
      client.name = sanitizeName(msg.name);
      client.car = sanitizeCarConfig(msg.car);
      send(client.ws, {
        type: 'welcome',
        playerId: client.id,
        onlineCount: clients.size,
        leaderboard,
      });
      break;
    }

    case 'car:update': {
      client.car = sanitizeCarConfig(msg.car);
      if (client.roomCode) {
        const room = rooms.get(client.roomCode);
        const player = room?.players.get(client.id);
        if (room && player) {
          player.car = { ...client.car };
          room.dirty = true;
        }
      }
      break;
    }

    case 'name:update': {
      client.name = sanitizeName(msg.name);
      if (client.roomCode) {
        const room = rooms.get(client.roomCode);
        const player = room?.players.get(client.id);
        if (room && player) {
          player.name = client.name;
          room.dirty = true;
        }
      }
      break;
    }

    case 'leaderboard:get': {
      send(client.ws, { type: 'leaderboard:updated', leaderboard });
      break;
    }

    case 'room:quick': {
      leaveCurrentRoom(client, false);
      const track = sanitizeTrack(msg.track);
      const distanceMode = sanitizeDistance(msg.distanceMode);

      // Find an open public multiplayer room in lobby phase
      let joinedRoom: InternalRoom | null = null;
      for (const candidate of rooms.values()) {
        if (
          !candidate.isSolo &&
          candidate.phase === 'lobby' &&
          candidate.players.size < MAX_PLAYERS_PER_ROOM
        ) {
          joinedRoom = candidate;
          break;
        }
      }

      if (joinedRoom) {
        const lane = getNextFreeLane(joinedRoom);
        joinedRoom.players.set(client.id, createPlayerEntry(client, false, lane));
        client.roomCode = joinedRoom.code;
        joinedRoom.lastActivityAt = now;
        joinedRoom.dirty = true;
        broadcastRoom(joinedRoom, {
          type: 'room:state',
          room: serializeRoom(joinedRoom),
        });
      } else {
        const code = generateRoomCode();
        const newRoom: InternalRoom = {
          code,
          isSolo: false,
          track,
          distanceMode,
          phase: 'lobby',
          countdownEndsAt: null,
          raceStartedAt: null,
          words: generateRaceWords(DISTANCE_INFO[distanceMode].wordsCount),
          players: new Map(),
          createdAt: now,
          lastActivityAt: now,
          dirty: true,
        };
        newRoom.players.set(client.id, createPlayerEntry(client, true, 0));
        rooms.set(code, newRoom);
        client.roomCode = code;
        broadcastRoom(newRoom, { type: 'room:state', room: serializeRoom(newRoom) });
      }
      break;
    }

    case 'room:create': {
      leaveCurrentRoom(client, false);
      const track = sanitizeTrack(msg.track);
      const distanceMode = sanitizeDistance(msg.distanceMode);
      const isSolo = Boolean(msg.isSolo);
      const code = generateRoomCode();
      const newRoom: InternalRoom = {
        code,
        isSolo,
        track,
        distanceMode,
        phase: 'lobby',
        countdownEndsAt: null,
        raceStartedAt: null,
        words: generateRaceWords(DISTANCE_INFO[distanceMode].wordsCount),
        players: new Map(),
        createdAt: now,
        lastActivityAt: now,
        dirty: true,
      };
      newRoom.players.set(client.id, createPlayerEntry(client, true, 0));
      if (isSolo) {
        // Fill grid with clearly labeled Practice Pacers so single players get an immediate race
        addBotToRoom(newRoom);
        addBotToRoom(newRoom);
        addBotToRoom(newRoom);
        rooms.set(code, newRoom);
        client.roomCode = code;
        startRoomCountdown(newRoom);
      } else {
        rooms.set(code, newRoom);
        client.roomCode = code;
        broadcastRoom(newRoom, { type: 'room:state', room: serializeRoom(newRoom) });
      }
      break;
    }

    case 'room:join': {
      const code = sanitizeRoomCode(msg.code);
      const room = rooms.get(code);
      if (!room || room.isSolo) {
        send(client.ws, { type: 'room:error', message: `Room "${code}" not found.` });
        return;
      }
      if (room.phase !== 'lobby') {
        send(client.ws, { type: 'room:error', message: 'That race is already underway.' });
        return;
      }
      if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
        // Evict a bot if a real player wants to join!
        const bot = Array.from(room.players.values()).find((p) => p.isBot);
        if (bot) {
          room.players.delete(bot.id);
        } else {
          send(client.ws, { type: 'room:error', message: 'That room is full (4/4).' });
          return;
        }
      }
      leaveCurrentRoom(client, false);
      const lane = getNextFreeLane(room);
      room.players.set(client.id, createPlayerEntry(client, false, lane));
      client.roomCode = room.code;
      room.lastActivityAt = now;
      room.dirty = true;
      broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
      break;
    }

    case 'room:leave': {
      leaveCurrentRoom(client, true);
      break;
    }

    case 'room:ready': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player || room.phase !== 'lobby') return;
      player.ready = Boolean(msg.ready);
      room.dirty = true;
      break;
    }

    case 'room:settings': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player || !player.isHost || room.phase !== 'lobby') return;
      room.track = sanitizeTrack(msg.track);
      room.distanceMode = sanitizeDistance(msg.distanceMode);
      room.words = generateRaceWords(DISTANCE_INFO[room.distanceMode].wordsCount);
      room.dirty = true;
      break;
    }

    case 'room:addBot': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player || !player.isHost || room.phase !== 'lobby') return;
      addBotToRoom(room);
      break;
    }

    case 'room:removeBots': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player || !player.isHost || room.phase !== 'lobby') return;
      for (const [id, p] of room.players.entries()) {
        if (p.isBot) room.players.delete(id);
      }
      room.dirty = true;
      break;
    }

    case 'room:start': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player || !player.isHost || room.phase !== 'lobby') return;
      startRoomCountdown(room);
      break;
    }

    case 'room:rematch': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player) return;
      if (room.isSolo || player.isHost || room.phase === 'finished') {
        startRoomCountdown(room);
      }
      break;
    }

    case 'race:telemetry': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player || room.phase !== 'racing') return;

      const maxDist = room.distanceMode;
      const elapsedSec = room.raceStartedAt ? Math.max(0.5, (now - room.raceStartedAt) / 1000) : 1;
      // Sanity cap on plausible typing distance rate to prevent corrupted updates
      const maxPlausibleDist = Math.min(maxDist, elapsedSec * 120 + 25);
      const nextDist = clampNumber(msg.distance, player.distance, maxPlausibleDist, player.distance);

      player.distance = nextDist;
      player.speedKmh = clampNumber(msg.speedKmh, 0, 420, player.speedKmh);
      player.rpm = clampNumber(msg.rpm, 1000, 9200, player.rpm);
      player.gear = Math.round(clampNumber(msg.gear, 1, 6, player.gear));
      player.wpm = clampNumber(msg.wpm, 0, 240, player.wpm);
      player.accuracy = clampNumber(msg.accuracy, 0, 100, player.accuracy);
      player.streak = Math.round(clampNumber(msg.streak, 0, 200, player.streak));
      player.wordsTyped = Math.round(clampNumber(msg.wordsTyped, 0, 200, player.wordsTyped));
      player.topSpeedKmh = Math.max(player.topSpeedKmh, clampNumber(msg.topSpeedKmh, 0, 420, 0));

      if (msg.finished && !player.finished && nextDist >= maxDist - 0.5) {
        player.finished = true;
        player.distance = maxDist;
        const authFinishMs = room.raceStartedAt ? now - room.raceStartedAt : 10000;
        player.finishTimeMs = Math.max(1500, authFinishMs);

        if (!player.isBot && !player.recordedLeaderboard && player.wpm > 0) {
          player.recordedLeaderboard = true;
          recordLeaderboardEntry({
            id: crypto.randomBytes(6).toString('hex'),
            playerName: player.name,
            wpm: Math.round(player.wpm),
            accuracy: Math.round(player.accuracy),
            finishTimeMs: Math.round(player.finishTimeMs),
            topSpeedKmh: Math.round(player.topSpeedKmh),
            track: room.track,
            distanceMode: room.distanceMode,
            chassis: player.car.chassis,
            paintHex: player.car.paintHex,
            createdAt: now,
          });
        }
      }

      room.lastActivityAt = now;
      room.dirty = true;
      break;
    }

    case 'powerup:activate': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      const player = room?.players.get(client.id);
      if (!room || !player || room.phase !== 'racing' || player.finished) return;
      if (!VALID_POWERUPS.includes(msg.powerUp)) return;

      const powerUp: PowerUpType = msg.powerUp;
      const info = POWERUP_INFO[powerUp];
      player.activePowerUp = powerUp;

      if (powerUp === 'nitro') {
        player.nitroUntil = now + info.durationMs;
        emitRoomNotice(room, `${player.name} fired Nitro Surge`, 'amber');
      } else if (powerUp === 'shield') {
        player.shieldUntil = now + info.durationMs;
        emitRoomNotice(room, `${player.name} raised Aero Shield`, 'cyan');
      } else if (powerUp === 'overdrive') {
        player.overdriveUntil = now + info.durationMs;
        emitRoomNotice(room, `${player.name} engaged Overdrive`, 'emerald');
      } else if (powerUp === 'emp') {
        let hitCount = 0;
        let blockedCount = 0;
        for (const other of room.players.values()) {
          if (other.id === player.id || other.finished) continue;
          if (other.shieldUntil > now) {
            blockedCount += 1;
            continue;
          }
          other.empSlowedUntil = now + info.durationMs;
          hitCount += 1;
          if (!other.isBot) {
            const otherClient = clients.get(other.id);
            if (otherClient) {
              send(otherClient.ws, {
                type: 'emp:hit',
                fromName: player.name,
                durationMs: info.durationMs,
              });
            }
          }
        }
        if (hitCount > 0) {
          emitRoomNotice(room, `${player.name} hit ${hitCount} rival${hitCount > 1 ? 's' : ''} with EMP`, 'red');
        } else if (blockedCount > 0) {
          emitRoomNotice(room, `${player.name}'s EMP was blocked by a Shield`, 'cyan');
        } else {
          emitRoomNotice(room, `${player.name} launched an EMP Pulse`, 'red');
        }
      }

      room.dirty = true;
      break;
    }
  }
}

function tickRooms() {
  const now = Date.now();
  const dtSec = TICK_INTERVAL_MS / 1000;

  for (const [code, room] of rooms.entries()) {
    // Cleanup abandoned empty rooms
    const humanCount = Array.from(room.players.values()).filter((p) => !p.isBot).length;
    if (humanCount === 0 || now - room.lastActivityAt > 1000 * 60 * 25) {
      rooms.delete(code);
      continue;
    }

    if (room.phase === 'countdown' && room.countdownEndsAt && now >= room.countdownEndsAt) {
      room.phase = 'racing';
      room.raceStartedAt = now;
      room.countdownEndsAt = null;
      room.dirty = true;
    }

    if (room.phase === 'racing' && room.raceStartedAt) {
      const elapsedSec = (now - room.raceStartedAt) / 1000;
      let allFinished = true;
      let anyHumanFinished = false;

      for (const player of room.players.values()) {
        // Clear expired activePowerUp badge
        if (
          player.nitroUntil < now &&
          player.shieldUntil < now &&
          player.overdriveUntil < now &&
          player.activePowerUp !== 'emp'
        ) {
          player.activePowerUp = null;
        }

        if (player.isBot && !player.finished) {
          const baseWpm = player.baseBotWpm ?? 60;
          const wave = Math.sin(elapsedSec * 0.45 + (player.nextBotTickBias ?? 0)) * 7;
          const empFactor = player.empSlowedUntil > now ? 0.52 : 1.0;
          const effWpm = Math.max(24, (baseWpm + wave) * empFactor);
          // Map WPM to meters/sec matching player physics calibration
          const metersPerSec = (effWpm * 0.215) + 3.0;
          player.distance = Math.min(room.distanceMode, player.distance + metersPerSec * dtSec);
          player.speedKmh = metersPerSec * 12.2;
          player.topSpeedKmh = Math.max(player.topSpeedKmh, player.speedKmh);
          player.wpm = effWpm;
          player.rpm = Math.min(8900, 2600 + effWpm * 52);
          player.gear = Math.min(6, Math.max(1, Math.floor(player.speedKmh / 48) + 1));
          player.wordsTyped = Math.floor(
            (player.distance / room.distanceMode) * DISTANCE_INFO[room.distanceMode].wordsCount
          );

          if (player.distance >= room.distanceMode) {
            player.finished = true;
            player.finishTimeMs = Math.round(now - room.raceStartedAt);
          }
          room.dirty = true;
        }

        if (!player.finished) allFinished = false;
        if (!player.isBot && player.finished) anyHumanFinished = true;
      }

      // End race if everyone finished, or in solo mode when the human finishes
      if (allFinished || (room.isSolo && anyHumanFinished)) {
        room.phase = 'finished';
        room.lastActivityAt = now;
        room.dirty = true;
      }
    }

    if (room.dirty) {
      room.dirty = false;
      broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
    }
  }
}

async function startServer() {
  loadLeaderboard();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', onlinePlayers: clients.size, activeRooms: rooms.size });
  });

  app.get('/api/leaderboard', (req, res) => {
    const trackFilter = typeof req.query.track === 'string' ? req.query.track : 'all';
    const distFilter = typeof req.query.distance === 'string' ? Number(req.query.distance) : 0;
    const filtered = leaderboard.filter((entry) => {
      if (trackFilter !== 'all' && VALID_TRACKS.includes(trackFilter as TrackId)) {
        if (entry.track !== trackFilter) return false;
      }
      if (distFilter && VALID_DISTANCES.includes(distFilter as DistanceMode)) {
        if (entry.distanceMode !== distFilter) return false;
      }
      return true;
    });
    res.json({ entries: filtered, onlineCount: clients.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

  wss.on('connection', (ws) => {
    const clientId = crypto.randomBytes(6).toString('hex');
    const client: InternalClient = {
      id: clientId,
      ws,
      name: 'Driver',
      car: { ...DEFAULT_CAR },
      roomCode: null,
      msgWindowStart: Date.now(),
      msgCount: 0,
    };
    clients.set(clientId, client);

    send(ws, {
      type: 'welcome',
      playerId: clientId,
      onlineCount: clients.size,
      leaderboard,
    });
    broadcastAll({ type: 'online:count', count: clients.size });

    ws.on('message', (data) => {
      handleMessage(client, typeof data === 'string' ? data : data.toString('utf-8'));
    });

    ws.on('close', () => {
      leaveCurrentRoom(client, false);
      clients.delete(clientId);
      broadcastAll({ type: 'online:count', count: clients.size });
    });

    ws.on('error', () => {
      leaveCurrentRoom(client, false);
      clients.delete(clientId);
    });
  });

  setInterval(tickRooms, TICK_INTERVAL_MS);

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Redline server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Redline server:', err);
  process.exit(1);
});

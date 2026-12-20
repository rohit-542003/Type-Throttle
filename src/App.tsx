import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  CarConfig,
  ClientMessage,
  DEFAULT_CAR,
  DistanceMode,
  LeaderboardEntry,
  POWERUP_INFO,
  PowerUpType,
  RaceEventNotice,
  RoomState,
  ServerMessage,
  TrackId,
} from './shared/types';
import { audioEngine } from './game/audio';
import {
  LiveSceneState,
  ProjectedRivalLabel,
  SceneMode,
  TrackSceneController,
} from './game/trackScene';
import { GaragePanel } from './components/GaragePanel';
import { LeaderboardView } from './components/LeaderboardView';
import { LobbyOverlay } from './components/LobbyOverlay';
import { RaceHUD } from './components/RaceHUD';
import { ResultsOverlay } from './components/ResultsOverlay';

type ViewMode = 'home' | 'garage';

const STORAGE_CAR_KEY = 'redline_car_config_v1';
const STORAGE_NAME_KEY = 'redline_driver_name_v1';

function loadSavedCar(): CarConfig {
  try {
    const raw = localStorage.getItem(STORAGE_CAR_KEY);
    if (!raw) return { ...DEFAULT_CAR };
    return { ...DEFAULT_CAR, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CAR };
  }
}

function loadSavedName(): string {
  try {
    const raw = localStorage.getItem(STORAGE_NAME_KEY);
    return raw && raw.trim().length >= 2 ? raw.trim().slice(0, 18) : 'Driver';
  } catch {
    return 'Driver';
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number>(0);

  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState('');
  const [onlineCount, setOnlineCount] = useState(1);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('home');

  const [playerName, setPlayerName] = useState<string>(() => loadSavedName());
  const [carConfig, setCarConfig] = useState<CarConfig>(() => loadSavedCar());
  const [selectedTrack, setSelectedTrack] = useState<TrackId>('coastal');
  const [selectedDistance, setSelectedDistance] = useState<DistanceMode>(450);

  const [room, setRoom] = useState<RoomState | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  // Active typing & driving telemetry state
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [typedChars, setTypedChars] = useState('');
  const [errorFlash, setErrorFlash] = useState(false);
  const [rpm, setRpm] = useState(1100);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [gear, setGear] = useState(1);
  const [wpm, setWpm] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [distance, setDistance] = useState(0);
  const [topSpeed, setTopSpeed] = useState(0);
  const [powerUpInventory, setPowerUpInventory] = useState<PowerUpType[]>([]);
  const [notice, setNotice] = useState<RaceEventNotice | null>(null);
  const [empHitAlert, setEmpHitAlert] = useState<string | null>(null);
  const [countdownText, setCountdownText] = useState<string | null>(null);
  const [rivalLabels, setRivalLabels] = useState<ProjectedRivalLabel[]>([]);

  // Mutable high-frequency physics refs for smooth 60fps Three.js loop
  const physRef = useRef({
    distance: 0,
    speedKmh: 0,
    rpm: 1100,
    gear: 1,
    wpm: 0,
    accuracy: 100,
    streak: 0,
    bestStreak: 0,
    wordsTyped: 0,
    topSpeedKmh: 0,
    totalKeys: 0,
    correctKeys: 0,
    finished: false,
    finishTimeMs: null as number | null,
    raceStartMs: 0,
    nitroUntil: 0,
    shieldUntil: 0,
    overdriveUntil: 0,
    empSlowedUntil: 0,
    empFlashTrigger: 0,
    shiftKickMs: 0,
    lastWordCompleteMs: 0,
    currentWordIndex: 0,
    typedChars: '',
    lastCountdownVal: '',
  });

  const roomRef = useRef<RoomState | null>(null);
  const playerIdRef = useRef('');
  const viewModeRef = useRef<ViewMode>('home');
  const carRef = useRef<CarConfig>(carConfig);
  const nameRef = useRef<string>(playerName);
  const trackRef = useRef<TrackId>(selectedTrack);
  const distRef = useRef<DistanceMode>(selectedDistance);
  const errorTimerRef = useRef<number>(0);
  const noticeTimerRef = useRef<number>(0);
  const empAlertTimerRef = useRef<number>(0);
  const lastTelemetryEmitRef = useRef<number>(0);
  const lastUiSyncRef = useRef<number>(0);

  roomRef.current = room;
  playerIdRef.current = playerId;
  viewModeRef.current = viewMode;
  carRef.current = carConfig;
  nameRef.current = playerName;
  trackRef.current = selectedTrack;
  distRef.current = selectedDistance;

  const sendWs = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const resetLocalRaceState = useCallback(() => {
    physRef.current = {
      distance: 0,
      speedKmh: 0,
      rpm: 1150,
      gear: 1,
      wpm: 0,
      accuracy: 100,
      streak: 0,
      bestStreak: 0,
      wordsTyped: 0,
      topSpeedKmh: 0,
      totalKeys: 0,
      correctKeys: 0,
      finished: false,
      finishTimeMs: null,
      raceStartMs: 0,
      nitroUntil: 0,
      shieldUntil: 0,
      overdriveUntil: 0,
      empSlowedUntil: 0,
      empFlashTrigger: 0,
      shiftKickMs: 0,
      lastWordCompleteMs: 0,
      currentWordIndex: 0,
      typedChars: '',
      lastCountdownVal: '',
    };
    setCurrentWordIndex(0);
    setTypedChars('');
    setErrorFlash(false);
    setRpm(1150);
    setSpeedKmh(0);
    setGear(1);
    setWpm(0);
    setAccuracy(100);
    setStreak(0);
    setBestStreak(0);
    setDistance(0);
    setTopSpeed(0);
    setPowerUpInventory([]);
    setEmpHitAlert(null);
    setNotice(null);
    setCountdownText(null);
  }, []);

  // Initialize WebSocket connection with auto-reconnect
  useEffect(() => {
    let active = true;

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) {
          ws.close();
          return;
        }
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'hello',
            name: nameRef.current,
            car: carRef.current,
          } satisfies ClientMessage)
        );
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'welcome':
            setPlayerId(msg.playerId);
            setOnlineCount(msg.onlineCount);
            setLeaderboard(msg.leaderboard);
            break;
          case 'online:count':
            setOnlineCount(msg.count);
            break;
          case 'leaderboard:updated':
            setLeaderboard(msg.leaderboard);
            break;
          case 'room:error':
            setRoomError(msg.message);
            window.setTimeout(() => setRoomError(null), 3500);
            break;
          case 'room:left':
            setRoom(null);
            resetLocalRaceState();
            audioEngine.stopEngine();
            break;
          case 'race:event':
            setNotice(msg.notice);
            clearTimeout(noticeTimerRef.current);
            noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2600);
            break;
          case 'emp:hit':
            physRef.current.empSlowedUntil = Date.now() + msg.durationMs;
            physRef.current.rpm = Math.max(1800, physRef.current.rpm - 2600);
            physRef.current.speedKmh = Math.max(40, physRef.current.speedKmh * 0.56);
            audioEngine.playPowerUp('emp');
            setEmpHitAlert(`EMP Hit from ${msg.fromName}!`);
            clearTimeout(empAlertTimerRef.current);
            empAlertTimerRef.current = window.setTimeout(() => setEmpHitAlert(null), 2000);
            break;
          case 'room:state': {
            const prevPhase = roomRef.current?.phase;
            const nextRoom = msg.room;
            setRoom(nextRoom);
            setRoomError(null);
            if (nextRoom.phase === 'countdown' && prevPhase !== 'countdown') {
              resetLocalRaceState();
              setViewMode('home');
              setShowLeaderboard(false);
              audioEngine.unlock();
              audioEngine.startEngine();
            }
            if (nextRoom.phase === 'racing' && prevPhase !== 'racing') {
              physRef.current.raceStartMs = Date.now();
              audioEngine.unlock();
              audioEngine.startEngine();
              audioEngine.playCountdown(true);
              setCountdownText('GO!');
              window.setTimeout(() => setCountdownText(null), 700);
            }
            if (nextRoom.phase === 'finished' && prevPhase !== 'finished') {
              audioEngine.stopEngine();
            }
            break;
          }
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        reconnectTimerRef.current = window.setTimeout(connect, 1800);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();
    return () => {
      active = false;
      clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      audioEngine.stopEngine();
    };
  }, [resetLocalRaceState]);

  // Mount Three.js 3D scene once inside isolated container ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const getSceneState = (): LiveSceneState => {
      const r = roomRef.current;
      const p = physRef.current;
      const now = Date.now();
      const inRace = r !== null && (r.phase === 'countdown' || r.phase === 'racing' || r.phase === 'finished');
      const mode: SceneMode = inRace ? 'race' : viewModeRef.current === 'garage' ? 'garage' : 'home';
      const me = r?.players.find((pl) => pl.id === playerIdRef.current);
      const rivals = r ? r.players.filter((pl) => pl.id !== playerIdRef.current) : [];

      return {
        mode,
        track: r ? r.track : trackRef.current,
        distanceMode: r ? r.distanceMode : distRef.current,
        playerCar: carRef.current,
        playerLane: me?.lane ?? 1,
        playerDistance: p.distance,
        playerSpeedKmh: p.speedKmh,
        playerRpm: p.rpm,
        playerNitro: p.nitroUntil > now,
        playerShield: p.shieldUntil > now,
        playerOverdrive: p.overdriveUntil > now,
        playerEmpFlash: p.empFlashTrigger,
        playerSlowed: p.empSlowedUntil > now,
        shiftKick: p.shiftKickMs,
        rivals,
        isCountdownOrRacing: r?.phase === 'countdown' || r?.phase === 'racing',
      };
    };

    const controller = new TrackSceneController(mount, getSceneState, (labels) => {
      setRivalLabels(labels);
    });

    return () => {
      controller.dispose();
    };
  }, []);

  // Racing physics, RPM decay, countdown display, & throttled WebSocket telemetry emit
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const step = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const now = Date.now();
      const r = roomRef.current;
      const p = physRef.current;

      if (r?.phase === 'countdown' && r.countdownEndsAt) {
        const rem = Math.max(0, r.countdownEndsAt - now);
        const label = rem > 2300 ? '3' : rem > 1300 ? '2' : rem > 300 ? '1' : 'GO!';
        if (label !== p.lastCountdownVal) {
          p.lastCountdownVal = label;
          setCountdownText(label);
          if (label !== 'GO!') audioEngine.playCountdown(false);
        }
        // Subtle revving idle on starting grid
        p.rpm = 1600 + Math.sin(ts * 0.01) * 320;
        audioEngine.updateEngine(p.rpm, 0, true, false);
      }

      if (r?.phase === 'racing') {
        const nitroActive = p.nitroUntil > now;
        const overdriveActive = p.overdriveUntil > now;
        const shieldActive = p.shieldUntil > now;
        const empSlowed = p.empSlowedUntil > now;

        if (!p.finished) {
          // Natural RPM & speed decay when player stops typing
          const decayRate = empSlowed ? 3000 : 1450;
          p.rpm = Math.max(1200, p.rpm - decayRate * dt);

          const baseTargetSpeed = ((p.rpm - 1100) / 7900) * 238;
          const powerBonus = (nitroActive ? 92 : 0) + (overdriveActive ? 54 : 0) + (shieldActive ? 22 : 0);
          const targetSpeed = (baseTargetSpeed + powerBonus) * (empSlowed ? 0.5 : 1.0);

          const accelLerp = targetSpeed > p.speedKmh ? 4.2 : 1.85;
          p.speedKmh += (targetSpeed - p.speedKmh) * Math.min(1, accelLerp * dt);
          p.topSpeedKmh = Math.max(p.topSpeedKmh, p.speedKmh);

          // Advance track distance proportionally to car speed (smoothly calibrated to finish word list!)
          const wordProgressTarget =
            (p.wordsTyped / Math.max(1, r.words.length)) * r.distanceMode;
          const speedMps = p.speedKmh / 12.2;
          p.distance += speedMps * dt;
          // Gently keep 3D car position tethered close to actual typing completion so fast typers always finish on the final word
          const tetherPull = (wordProgressTarget - p.distance) * 1.9 * dt;
          p.distance = Math.max(0, Math.min(r.distanceMode - 0.5, p.distance + tetherPull));

          // Gear mapping 1..6 based on speed
          p.gear = Math.min(6, Math.max(1, Math.floor(p.speedKmh / 44) + 1));

          // Live WPM calculation
          const elapsedMin = Math.max(0.04, (now - (p.raceStartMs || now)) / 60000);
          p.wpm = (p.correctKeys / 5) / elapsedMin;
          p.accuracy =
            p.totalKeys > 0 ? Math.min(100, (p.correctKeys / p.totalKeys) * 100) : 100;

          audioEngine.updateEngine(p.rpm, p.speedKmh, true, nitroActive || overdriveActive);
        } else {
          // Gentle coast down after crossing finish line
          p.speedKmh = Math.max(0, p.speedKmh - 55 * dt);
          p.rpm = Math.max(1150, p.rpm - 2200 * dt);
          audioEngine.updateEngine(p.rpm, p.speedKmh, false, false);
        }

        // Throttled React HUD update (~20 Hz)
        if (ts - lastUiSyncRef.current > 50) {
          lastUiSyncRef.current = ts;
          setRpm(p.rpm);
          setSpeedKmh(p.speedKmh);
          setGear(p.gear);
          setWpm(p.wpm);
          setAccuracy(Math.round(p.accuracy));
          setDistance(p.distance);
          setTopSpeed(p.topSpeedKmh);
        }

        // Throttled WebSocket telemetry emit (~15 Hz)
        if (ts - lastTelemetryEmitRef.current > 66) {
          lastTelemetryEmitRef.current = ts;
          sendWs({
            type: 'race:telemetry',
            distance: p.distance,
            speedKmh: p.speedKmh,
            rpm: p.rpm,
            gear: p.gear,
            wpm: p.wpm,
            accuracy: p.accuracy,
            streak: p.streak,
            wordsTyped: p.wordsTyped,
            topSpeedKmh: p.topSpeedKmh,
            finished: p.finished,
            finishTimeMs: p.finishTimeMs,
          });
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [sendWs]);

  const handleCarChange = useCallback(
    (next: CarConfig) => {
      setCarConfig(next);
      try {
        localStorage.setItem(STORAGE_CAR_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      sendWs({ type: 'car:update', car: next });
    },
    [sendWs]
  );

  const handleNameChange = useCallback(
    (next: string) => {
      const cleaned = next.slice(0, 18);
      setPlayerName(cleaned);
      try {
        localStorage.setItem(STORAGE_NAME_KEY, cleaned);
      } catch {
        // ignore
      }
      sendWs({ type: 'name:update', name: cleaned });
    },
    [sendWs]
  );

  const handleUsePowerUp = useCallback(
    (slotIndex: number) => {
      const r = roomRef.current;
      if (!r || r.phase !== 'racing' || physRef.current.finished) return;
      setPowerUpInventory((inv) => {
        const powerUp = inv[slotIndex];
        if (!powerUp) return inv;
        const now = Date.now();
        const info = POWERUP_INFO[powerUp];
        if (powerUp === 'nitro') {
          physRef.current.nitroUntil = now + info.durationMs;
          physRef.current.rpm = Math.min(9000, physRef.current.rpm + 2400);
          physRef.current.speedKmh += 48;
        } else if (powerUp === 'shield') {
          physRef.current.shieldUntil = now + info.durationMs;
        } else if (powerUp === 'overdrive') {
          physRef.current.overdriveUntil = now + info.durationMs;
          physRef.current.rpm = 8900;
        } else if (powerUp === 'emp') {
          physRef.current.empFlashTrigger = now;
        }
        physRef.current.shiftKickMs = now;
        audioEngine.unlock();
        audioEngine.playPowerUp(powerUp);
        sendWs({ type: 'powerup:activate', powerUp });
        return inv.filter((_, i) => i !== slotIndex);
      });
    },
    [sendWs]
  );

  const handleCharInput = useCallback(
    (char: string) => {
      const r = roomRef.current;
      const p = physRef.current;
      if (!r || r.phase !== 'racing' || p.finished) return;

      const currentWord = r.words[p.currentWordIndex];
      if (!currentWord) return;

      // Ignore accidental trailing space right after completing previous word
      if (char === ' ' && p.typedChars.length === 0 && Date.now() - p.lastWordCompleteMs < 450) {
        return;
      }

      audioEngine.unlock();
      const expected = currentWord[p.typedChars.length];
      p.totalKeys += 1;

      if (char === expected) {
        p.correctKeys += 1;
        const overdriveMult = p.overdriveUntil > Date.now() ? 1.85 : 1.0;
        // Keystroke spikes engine RPM!
        p.rpm = Math.min(9000, p.rpm + 640 * overdriveMult);
        p.speedKmh = Math.min(360, p.speedKmh + 8.5 * overdriveMult);
        audioEngine.playKey(true, p.streak);

        const nextTyped = p.typedChars + char;
        if (nextTyped.length >= currentWord.length) {
          // Word completed -> gear shift punch + streak reward check
          p.typedChars = '';
          p.currentWordIndex += 1;
          p.wordsTyped += 1;
          p.streak += 1;
          p.bestStreak = Math.max(p.bestStreak, p.streak);
          p.lastWordCompleteMs = Date.now();
          p.shiftKickMs = Date.now();
          p.rpm = Math.min(9000, Math.max(p.rpm, 6600));
          audioEngine.playShift();

          setTypedChars('');
          setCurrentWordIndex(p.currentWordIndex);
          setStreak(p.streak);
          setBestStreak(p.bestStreak);

          // Streak milestone power-ups (3: Nitro, 6: Shield, 9: EMP, 12+: Overdrive)
          let award: PowerUpType | null = null;
          if (p.streak === 3) award = 'nitro';
          else if (p.streak === 6) award = 'shield';
          else if (p.streak === 9) award = 'emp';
          else if (p.streak >= 12 && p.streak % 3 === 0) {
            award = p.streak % 6 === 0 ? 'overdrive' : 'nitro';
          }
          if (award) {
            setPowerUpInventory((inv) => {
              if (inv.length >= 3) return inv;
              return [...inv, award!];
            });
            setNotice({
              id: `pw-${Date.now()}`,
              text: `Earned ${POWERUP_INFO[award].label}!`,
              tone: award === 'shield' ? 'cyan' : award === 'emp' ? 'red' : award === 'overdrive' ? 'emerald' : 'amber',
              createdAt: Date.now(),
            });
            clearTimeout(noticeTimerRef.current);
            noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2200);
          }

          // Finish race immediately on final word!
          if (p.currentWordIndex >= r.words.length) {
            p.finished = true;
            p.distance = r.distanceMode;
            p.finishTimeMs = Math.max(1500, Date.now() - (p.raceStartMs || Date.now()));
            const elapsedMin = Math.max(0.05, p.finishTimeMs / 60000);
            p.wpm = (p.correctKeys / 5) / elapsedMin;
            p.accuracy = p.totalKeys > 0 ? Math.min(100, (p.correctKeys / p.totalKeys) * 100) : 100;

            setDistance(r.distanceMode);
            setWpm(p.wpm);
            setAccuracy(Math.round(p.accuracy));
            audioEngine.playFinish();
            sendWs({
              type: 'race:telemetry',
              distance: r.distanceMode,
              speedKmh: p.speedKmh,
              rpm: p.rpm,
              gear: p.gear,
              wpm: p.wpm,
              accuracy: p.accuracy,
              streak: p.streak,
              wordsTyped: p.wordsTyped,
              topSpeedKmh: p.topSpeedKmh,
              finished: true,
              finishTimeMs: p.finishTimeMs,
            });
          }
        } else {
          p.typedChars = nextTyped;
          setTypedChars(nextTyped);
        }
      } else {
        // Misfire / wrong character sputter
        p.streak = 0;
        p.rpm = Math.max(1200, p.rpm - 1150);
        p.speedKmh = Math.max(0, p.speedKmh - 9);
        setStreak(0);
        setErrorFlash(true);
        audioEngine.playKey(false);
        clearTimeout(errorTimerRef.current);
        errorTimerRef.current = window.setTimeout(() => setErrorFlash(false), 200);
      }
    },
    [sendWs]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioEngine.setMuted(next);
      return next;
    });
  }, []);

  const inActiveRace =
    room !== null && (room.phase === 'countdown' || room.phase === 'racing' || room.phase === 'finished');
  const nowMs = Date.now();

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0B0E14]">
      {/* Isolated Full-Viewport 3D WebGL Canvas */}
      <div
        ref={canvasMountRef}
        className={`absolute inset-0 z-0 ${viewMode === 'garage' && !inActiveRace ? 'cursor-grab active:cursor-grabbing' : ''}`}
      />

      {/* Top Navigation Bar (Clean 3-Zone Contract — hidden during active racing) */}
      {!inActiveRace && (
        <header className="pointer-events-auto fixed top-0 inset-x-0 z-30 h-16 px-6 md:px-10 flex items-center justify-between gap-8 bg-gradient-to-b from-[#0B0E14]/90 to-transparent">
          {/* Zone 1: Wordmark */}
          <button
            type="button"
            onClick={() => {
              setViewMode('home');
              setShowLeaderboard(false);
            }}
            className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Redline
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setViewMode('home');
                setShowLeaderboard(false);
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                viewMode === 'home' && !showLeaderboard
                  ? 'text-white border-b-2 border-[#D92B2B]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Race
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('garage');
                setShowLeaderboard(false);
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                viewMode === 'garage' && !showLeaderboard
                  ? 'text-white border-b-2 border-[#D92B2B]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Garage
            </button>
            <button
              type="button"
              onClick={() => {
                sendWs({ type: 'leaderboard:get' });
                setShowLeaderboard(true);
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                showLeaderboard
                  ? 'text-white border-b-2 border-[#D92B2B]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Leaderboard
            </button>
          </nav>

          {/* Zone 3: Single primary action (Audio toggle or quick action) */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="h-9 w-9 rounded-lg border border-white/15 bg-[#0B0E14]/75 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>
      )}

      {/* Home / Lobby Overlay */}
      {!inActiveRace && viewMode === 'home' && !showLeaderboard && (
        <LobbyOverlay
          playerId={playerId}
          playerName={playerName}
          onNameChange={handleNameChange}
          selectedTrack={selectedTrack}
          onTrackChange={setSelectedTrack}
          selectedDistance={selectedDistance}
          onDistanceChange={setSelectedDistance}
          onlineCount={onlineCount}
          connected={connected}
          room={room}
          roomError={roomError}
          onQuickMatch={() => {
            audioEngine.unlock();
            sendWs({
              type: 'room:quick',
              track: selectedTrack,
              distanceMode: selectedDistance,
            });
          }}
          onCreatePrivate={() => {
            audioEngine.unlock();
            sendWs({
              type: 'room:create',
              track: selectedTrack,
              distanceMode: selectedDistance,
              isSolo: false,
            });
          }}
          onJoinCode={(code) => {
            audioEngine.unlock();
            sendWs({ type: 'room:join', code });
          }}
          onSoloRace={() => {
            audioEngine.unlock();
            sendWs({
              type: 'room:create',
              track: selectedTrack,
              distanceMode: selectedDistance,
              isSolo: true,
            });
          }}
          onLeaveRoom={() => sendWs({ type: 'room:leave' })}
          onToggleReady={(ready) => sendWs({ type: 'room:ready', ready })}
          onRoomSettings={(track, distanceMode) =>
            sendWs({ type: 'room:settings', track, distanceMode })
          }
          onAddBot={() => sendWs({ type: 'room:addBot' })}
          onRemoveBots={() => sendWs({ type: 'room:removeBots' })}
          onStartRace={() => sendWs({ type: 'room:start' })}
          onOpenGarage={() => setViewMode('garage')}
        />
      )}

      {/* Live 3D Garage Customizer Dock */}
      {!inActiveRace && viewMode === 'garage' && !showLeaderboard && (
        <GaragePanel
          car={carConfig}
          onChange={handleCarChange}
          onDone={() => setViewMode('home')}
        />
      )}

      {/* Real-time Global Leaderboard */}
      {showLeaderboard && (
        <LeaderboardView
          entries={leaderboard}
          playerName={playerName}
          onlineCount={onlineCount}
          onClose={() => setShowLeaderboard(false)}
          onStartRace={() => {
            audioEngine.unlock();
            sendWs({
              type: 'room:create',
              track: selectedTrack,
              distanceMode: selectedDistance,
              isSolo: true,
            });
          }}
        />
      )}

      {/* Active Race HUD */}
      {room && (room.phase === 'countdown' || room.phase === 'racing') && (
        <RaceHUD
          room={room}
          playerId={playerId}
          currentWordIndex={currentWordIndex}
          typedChars={typedChars}
          errorFlash={errorFlash}
          rpm={rpm}
          speedKmh={speedKmh}
          gear={gear}
          wpm={wpm}
          accuracy={accuracy}
          streak={streak}
          distance={distance}
          powerUpInventory={powerUpInventory}
          nitroActive={physRef.current.nitroUntil > nowMs}
          shieldActive={physRef.current.shieldUntil > nowMs}
          overdriveActive={physRef.current.overdriveUntil > nowMs}
          empSlowed={physRef.current.empSlowedUntil > nowMs}
          empHitAlert={empHitAlert}
          notice={notice}
          countdownText={countdownText}
          rivalLabels={rivalLabels}
          muted={muted}
          onToggleMute={toggleMute}
          onLeave={() => sendWs({ type: 'room:leave' })}
          onUsePowerUp={handleUsePowerUp}
          onCharInput={handleCharInput}
        />
      )}

      {/* Post-Race Results Overlay */}
      {room && room.phase === 'finished' && !showLeaderboard && (
        <ResultsOverlay
          room={room}
          playerId={playerId}
          myWpm={wpm}
          myAccuracy={accuracy}
          myTopSpeed={topSpeed}
          myBestStreak={bestStreak}
          onRematch={() => sendWs({ type: 'room:rematch' })}
          onOpenLeaderboard={() => {
            sendWs({ type: 'leaderboard:get' });
            setShowLeaderboard(true);
          }}
          onExit={() => sendWs({ type: 'room:leave' })}
        />
      )}
    </div>
  );
}

import React, { useEffect, useRef } from 'react';
import { Flame, LogOut, Shield, Volume2, VolumeX, Zap, Gauge } from 'lucide-react';
import {
  POWERUP_INFO,
  PlayerPublicState,
  PowerUpType,
  RaceEventNotice,
  RoomState,
} from '../shared/types';
import { ProjectedRivalLabel } from '../game/trackScene';
import { Tachometer } from './Tachometer';

interface RaceHUDProps {
  room: RoomState;
  playerId: string;
  currentWordIndex: number;
  typedChars: string;
  errorFlash: boolean;
  rpm: number;
  speedKmh: number;
  gear: number;
  wpm: number;
  accuracy: number;
  streak: number;
  distance: number;
  powerUpInventory: PowerUpType[];
  nitroActive: boolean;
  shieldActive: boolean;
  overdriveActive: boolean;
  empSlowed: boolean;
  empHitAlert: string | null;
  notice: RaceEventNotice | null;
  countdownText: string | null;
  rivalLabels: ProjectedRivalLabel[];
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
  onUsePowerUp: (slotIndex: number) => void;
  onCharInput: (char: string) => void;
}

const POWERUP_ICONS: Record<PowerUpType, React.ReactNode> = {
  nitro: <Flame className="w-4 h-4" />,
  shield: <Shield className="w-4 h-4" />,
  emp: <Zap className="w-4 h-4" />,
  overdrive: <Gauge className="w-4 h-4" />,
};

export const RaceHUD: React.FC<RaceHUDProps> = ({
  room,
  playerId,
  currentWordIndex,
  typedChars,
  errorFlash,
  rpm,
  speedKmh,
  gear,
  wpm,
  accuracy,
  streak,
  distance,
  powerUpInventory,
  nitroActive,
  shieldActive,
  overdriveActive,
  empSlowed,
  empHitAlert,
  notice,
  countdownText,
  rivalLabels,
  muted,
  onToggleMute,
  onLeave,
  onUsePowerUp,
  onCharInput,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep invisible typing input focused during countdown/racing
  useEffect(() => {
    const focusInput = () => {
      if (room.phase === 'racing' || room.phase === 'countdown') {
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    focusInput();
    window.addEventListener('pointerdown', focusInput);
    return () => window.removeEventListener('pointerdown', focusInput);
  }, [room.phase]);

  // Global key handler so typing works seamlessly even without clicking the input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        e.preventDefault();
        onUsePowerUp(Number(e.key) - 1);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        onUsePowerUp(0);
        return;
      }
      if (room.phase !== 'racing') return;
      if (e.key.length === 1 && /^[a-zA-Z ]$/.test(e.key)) {
        e.preventDefault();
        onCharInput(e.key.toLowerCase());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [room.phase, onCharInput, onUsePowerUp]);

  const sortedStandings: PlayerPublicState[] = [...room.players].sort((a, b) => {
    const da = a.id === playerId ? distance : a.distance;
    const db = b.id === playerId ? distance : b.distance;
    if (a.finished && b.finished) return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return db - da;
  });

  const myPlacement = Math.max(1, sortedStandings.findIndex((p) => p.id === playerId) + 1);
  const progressPct = Math.min(100, (distance / room.distanceMode) * 100);
  const currentWord = room.words[currentWordIndex] ?? '';
  const upcomingWords = room.words.slice(currentWordIndex + 1, currentWordIndex + 5);

  // Next streak milestone
  const nextReq =
    streak < 3 ? 3 : streak < 6 ? 6 : streak < 9 ? 9 : streak < 12 ? 12 : ((Math.floor(streak / 3) + 1) * 3);
  const prevReq = Math.max(0, nextReq - 3);
  const streakPct = Math.min(100, ((streak - prevReq) / Math.max(1, nextReq - prevReq)) * 100);
  const nextRewardLabel =
    nextReq === 3 ? 'Nitro' : nextReq === 6 ? 'Shield' : nextReq === 9 ? 'EMP' : 'Overdrive';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Hidden capture input for mobile/on-screen keyboards */}
      <input
        ref={inputRef}
        type="text"
        aria-label="Race typing input"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="sr-only"
        onChange={(e) => {
          const val = e.target.value;
          if (val.length > 0 && room.phase === 'racing') {
            onCharInput(val.slice(-1).toLowerCase());
          }
          e.target.value = '';
        }}
      />

      {/* EMP Hit edge flash */}
      {empHitAlert && (
        <div className="animate-emp-flash fixed inset-0 border-4 border-red-500/80 bg-red-500/15 pointer-events-none" />
      )}

      {/* Projected 3D rival floating nameplates */}
      {rivalLabels.map((lbl) => (
        <div
          key={lbl.id}
          className="fixed -translate-x-1/2 -translate-y-full pointer-events-none flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0B0E14]/82 border border-white/12 text-[11px] font-medium whitespace-nowrap"
          style={{ left: `${lbl.x}px`, top: `${lbl.y}px` }}
        >
          <span className="font-mono-tabular text-amber-400 font-semibold">P{lbl.placement}</span>
          <span className="text-slate-100">{lbl.name}</span>
          {lbl.isBot && <span className="text-[10px] text-slate-400">PACER</span>}
          <span className="text-slate-400 font-mono-tabular">
            {lbl.distanceDelta > 0 ? `+${lbl.distanceDelta}m` : `${lbl.distanceDelta}m`}
          </span>
          {lbl.shielded && <Shield className="w-3 h-3 text-cyan-400" />}
          {lbl.slowed && <Zap className="w-3 h-3 text-red-400" />}
        </div>
      ))}

      {/* Top HUD strip */}
      <div className="flex items-start justify-between gap-4 px-5 pt-4">
        {/* Top-left: live position & standings */}
        <div className="pointer-events-auto bg-[#0B0E14]/88 border border-white/10 rounded-lg px-3.5 py-2.5 min-w-[200px]">
          <div className="flex items-baseline justify-between gap-4 border-b border-white/10 pb-1.5 mb-1.5">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-bold text-white tabular-nums leading-none">
                {myPlacement}
              </span>
              <span className="text-xs text-slate-400 font-mono-tabular">
                / {room.players.length}
              </span>
            </div>
            <div className="text-xs text-slate-400 font-mono-tabular">
              {Math.round(distance)} / {room.distanceMode}m
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {sortedStandings.map((p, idx) => {
              const isMe = p.id === playerId;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-3 text-xs ${
                    isMe ? 'text-white font-semibold' : 'text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono-tabular w-4 text-slate-500">{idx + 1}.</span>
                    <span
                      className="w-2 h-2 rounded-[1px] shrink-0"
                      style={{ backgroundColor: p.car.paintHex }}
                    />
                    <span className="truncate max-w-[100px]">{p.name}</span>
                  </div>
                  <span className="font-mono-tabular text-[11px]">
                    {p.finished ? 'FIN' : `${Math.round(isMe ? wpm : p.wpm)} wpm`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top-center: linear track progress bar */}
        <div className="hidden md:flex flex-col items-center gap-1.5 flex-1 max-w-md pt-1">
          <div className="w-full h-2.5 bg-[#0B0E14]/88 border border-white/12 rounded-sm relative overflow-visible">
            <div
              className="h-full bg-amber-500/80 transition-all duration-100 rounded-l-sm"
              style={{ width: `${progressPct}%` }}
            />
            {sortedStandings.map((p) => {
              const d = p.id === playerId ? distance : p.distance;
              const pct = Math.min(100, (d / room.distanceMode) * 100);
              const isMe = p.id === playerId;
              return (
                <div
                  key={p.id}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-[2px] border border-[#0B0E14]"
                  style={{
                    left: `${pct}%`,
                    width: isMe ? '12px' : '9px',
                    height: isMe ? '16px' : '11px',
                    backgroundColor: p.car.paintHex,
                    zIndex: isMe ? 10 : 5,
                  }}
                  title={p.name}
                />
              );
            })}
          </div>
          <div className="w-full flex justify-between text-[11px] font-mono-tabular text-slate-300/90 px-0.5">
            <span>START</span>
            <span>{Math.round(progressPct)}% · {accuracy}% ACC</span>
            <span>FINISH</span>
          </div>
        </div>

        {/* Top-right: audio & exit controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="h-9 w-9 flex items-center justify-center rounded-lg bg-[#0B0E14]/88 border border-white/12 text-slate-200 hover:bg-[#171E2B] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={onLeave}
            className="h-9 px-3 flex items-center gap-1.5 rounded-lg bg-[#0B0E14]/88 border border-white/12 text-xs font-medium text-slate-200 hover:bg-[#171E2B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Center floating alerts (Countdown / Power-up event / EMP Hit) */}
      <div className="flex flex-col items-center justify-center gap-2 min-h-[96px]">
        {countdownText && (
          <div
            key={countdownText}
            className="animate-countdown-pop font-display text-7xl md:text-8xl font-bold tracking-wider text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.8)]"
            style={{ color: countdownText === 'GO!' ? '#F59E0B' : '#F8FAFC' }}
          >
            {countdownText}
          </div>
        )}
        {empHitAlert && !countdownText && (
          <div className="px-4 py-1.5 rounded-md bg-red-600/90 border border-red-300/40 text-white font-display font-semibold text-sm tracking-wide">
            {empHitAlert}
          </div>
        )}
        {notice && !countdownText && !empHitAlert && (
          <div
            key={notice.id}
            className="px-3.5 py-1 rounded-md bg-[#0B0E14]/90 border border-white/15 text-xs font-medium tracking-wide"
            style={{
              color:
                notice.tone === 'amber'
                  ? '#FCD34D'
                  : notice.tone === 'cyan'
                  ? '#67E8F9'
                  : notice.tone === 'emerald'
                  ? '#6EE7B7'
                  : '#FCA5A5',
            }}
          >
            {notice.text}
          </div>
        )}
      </div>

      {/* Bottom Unified Cockpit Dock: Tachometer + RPM Typing Engine + Power-Up Slots */}
      <div className="w-full flex justify-center px-3 pb-3 md:pb-5">
        <div
          className={`pointer-events-auto w-full max-w-[920px] bg-[#0B0E14]/92 border rounded-xl px-4 py-3 flex flex-col md:flex-row items-center gap-4 shadow-2xl ${
            empSlowed
              ? 'border-red-500/60'
              : nitroActive
              ? 'border-cyan-400/50'
              : overdriveActive
              ? 'border-emerald-400/50'
              : 'border-white/12'
          } ${errorFlash ? 'animate-shake-subtle' : ''}`}
        >
          {/* Left: RPM Tachometer */}
          <Tachometer
            rpm={rpm}
            speedKmh={speedKmh}
            gear={gear}
            wpm={wpm}
            nitro={nitroActive || overdriveActive}
            slowed={empSlowed}
          />

          <div className="hidden md:block w-px h-28 bg-white/10 shrink-0" />

          {/* Center: Typing Word Deck coupled to RPM */}
          <div className="flex-1 w-full min-w-0 flex flex-col justify-between gap-2.5">
            {/* Active status text row */}
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-400 whitespace-nowrap">
                <span>Streak</span>
                <span className="font-mono-tabular text-amber-400 font-semibold">{streak}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-300">
                  {nextRewardLabel} in {Math.max(1, nextReq - streak)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-medium whitespace-nowrap">
                {nitroActive && <span className="text-amber-400">NITRO ACTIVE</span>}
                {shieldActive && <span className="text-cyan-400">SHIELD UP</span>}
                {overdriveActive && <span className="text-emerald-400">OVERDRIVE 2X</span>}
                {empSlowed && <span className="text-red-400">EMP SLOW</span>}
              </div>
            </div>

            {/* Streak charge bar */}
            <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-150"
                style={{ width: `${streakPct}%` }}
              />
            </div>

            {/* Main word typing display */}
            <div
              onClick={() => inputRef.current?.focus({ preventScroll: true })}
              className={`w-full rounded-lg border px-4 py-3.5 flex items-baseline gap-4 overflow-hidden cursor-text ${
                errorFlash
                  ? 'bg-red-950/55 border-red-500/70'
                  : 'bg-[#121824] border-white/10'
              }`}
            >
              {currentWord ? (
                <>
                  <div className="font-mono-tabular text-2xl md:text-3xl font-semibold tracking-wide whitespace-nowrap shrink-0">
                    {currentWord.split('').map((ch, idx) => {
                      const typed = idx < typedChars.length;
                      const isCursor = idx === typedChars.length;
                      return (
                        <span
                          key={idx}
                          className={
                            typed
                              ? 'text-emerald-400'
                              : isCursor
                              ? 'text-white underline decoration-amber-400 decoration-2 underline-offset-4'
                              : 'text-slate-400'
                          }
                        >
                          {ch}
                        </span>
                      );
                    })}
                  </div>
                  <div className="flex items-baseline gap-4 text-lg md:text-xl font-mono-tabular text-slate-600 whitespace-nowrap overflow-hidden">
                    {upcomingWords.map((w, i) => (
                      <span key={`${currentWordIndex}-${i}`}>{w}</span>
                    ))}
                  </div>
                </>
              ) : (
                <span className="font-display text-xl text-emerald-400 font-semibold">
                  Finish line crossed!
                </span>
              )}
            </div>

            {/* Concise control hint */}
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>
                {room.phase === 'countdown'
                  ? 'Get ready to launch on green'
                  : 'Type words accurately to build RPM and shift up'}
              </span>
              <span className="font-mono-tabular hidden sm:inline">
                Keys 1 / 2 / 3 · Trigger power-up
              </span>
            </div>
          </div>

          <div className="hidden md:block w-px h-28 bg-white/10 shrink-0" />

          {/* Right: 3 Power-Up Slots */}
          <div className="flex md:flex-col gap-2 shrink-0 w-full md:w-[144px]">
            {[0, 1, 2].map((slot) => {
              const pType = powerUpInventory[slot];
              const info = pType ? POWERUP_INFO[pType] : null;
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={!pType || room.phase !== 'racing'}
                  onClick={() => onUsePowerUp(slot)}
                  className={`flex-1 flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                    info
                      ? 'bg-[#171F2E] border-white/20 hover:bg-[#1E293B] cursor-pointer text-white'
                      : 'bg-[#10151F]/60 border-white/8 text-slate-600 cursor-default'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: info ? `${info.color}26` : 'rgba(255,255,255,0.04)',
                      color: info ? info.color : '#475569',
                    }}
                  >
                    {pType ? POWERUP_ICONS[pType] : <span className="text-[11px] font-mono-tabular">{slot + 1}</span>}
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="text-[11px] font-semibold truncate">
                      {info ? info.label : 'Empty Slot'}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {info ? `Key ${slot + 1}` : 'Build streak'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

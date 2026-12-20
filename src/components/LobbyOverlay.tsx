import React, { useState } from 'react';
import { Check, Copy, Play, Plus, Trash2, Users } from 'lucide-react';
import {
  CHASSIS_INFO,
  DISTANCE_INFO,
  DistanceMode,
  RoomState,
  TRACK_INFO,
  TrackId,
  VALID_DISTANCES,
  VALID_TRACKS,
} from '../shared/types';

interface LobbyOverlayProps {
  playerId: string;
  playerName: string;
  onNameChange: (name: string) => void;
  selectedTrack: TrackId;
  onTrackChange: (track: TrackId) => void;
  selectedDistance: DistanceMode;
  onDistanceChange: (dist: DistanceMode) => void;
  onlineCount: number;
  connected: boolean;
  room: RoomState | null;
  roomError: string | null;
  onQuickMatch: () => void;
  onCreatePrivate: () => void;
  onJoinCode: (code: string) => void;
  onSoloRace: () => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onRoomSettings: (track: TrackId, dist: DistanceMode) => void;
  onAddBot: () => void;
  onRemoveBots: () => void;
  onStartRace: () => void;
  onOpenGarage: () => void;
}

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  playerId,
  playerName,
  onNameChange,
  selectedTrack,
  onTrackChange,
  selectedDistance,
  onDistanceChange,
  onlineCount,
  connected,
  room,
  roomError,
  onQuickMatch,
  onCreatePrivate,
  onJoinCode,
  onSoloRace,
  onLeaveRoom,
  onToggleReady,
  onRoomSettings,
  onAddBot,
  onRemoveBots,
  onStartRace,
  onOpenGarage,
}) => {
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copied, setCopied] = useState(false);

  const me = room?.players.find((p) => p.id === playerId) ?? null;
  const isHost = Boolean(me?.isHost);
  const botCount = room ? room.players.filter((p) => p.isBot).length : 0;

  const copyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  if (room && room.phase === 'lobby') {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-start px-6 md:px-12 pt-16 pb-6">
        <div className="pointer-events-auto w-full max-w-[440px] bg-[#0B0E14]/92 border border-white/12 rounded-xl p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5 mb-4">
            <div>
              <div className="text-xs text-slate-400">Multiplayer Grid</div>
              <div className="flex items-center gap-2.5 mt-0.5">
                <span className="font-display text-3xl font-bold tracking-widest text-white font-mono-tabular">
                  {room.code}
                </span>
                <button
                  type="button"
                  onClick={copyCode}
                  className="px-2 py-1 rounded border border-white/12 text-[11px] text-slate-300 hover:text-white hover:bg-white/5 flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="text-xs text-slate-400 hover:text-white px-2.5 py-1.5 rounded border border-white/10 cursor-pointer"
            >
              Leave
            </button>
          </div>

          {/* Connected drivers list */}
          <div className="mb-4">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Drivers ({room.players.length}/4)</span>
              {isHost && (
                <div className="flex items-center gap-2">
                  {room.players.length < 4 && (
                    <button
                      type="button"
                      onClick={onAddBot}
                      className="text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Pacer</span>
                    </button>
                  )}
                  {botCount > 0 && (
                    <button
                      type="button"
                      onClick={onRemoveBots}
                      className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              {room.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#121823] border border-white/8 text-sm"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3 h-3 rounded-[2px] shrink-0"
                      style={{ backgroundColor: p.car.paintHex }}
                    />
                    <div className="min-w-0">
                      <div className="text-white font-medium truncate">
                        {p.name}
                        {p.id === playerId && <span className="text-xs text-slate-400 ml-1.5">you</span>}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {CHASSIS_INFO[p.car.chassis].label} · #{p.car.number}
                        {p.isBot ? ' · Pacer' : p.isHost ? ' · Host' : ''}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      p.ready || p.isHost || p.isBot ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {p.isHost ? 'Host' : p.ready || p.isBot ? 'Ready' : 'Waiting'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Host track / distance controls */}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div>
              <div className="text-[11px] text-slate-400 mb-1.5">Circuit</div>
              <div className="flex flex-col gap-1">
                {VALID_TRACKS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onRoomSettings(t, room.distanceMode)}
                    className={`px-2.5 py-1.5 rounded text-xs text-left border transition-colors ${
                      room.track === t
                        ? 'bg-[#1D2738] border-amber-500/70 text-white font-medium'
                        : 'bg-[#121823] border-white/8 text-slate-400'
                    } ${isHost ? 'cursor-pointer hover:text-white' : 'cursor-default opacity-80'}`}
                  >
                    {TRACK_INFO[t].name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1.5">Distance</div>
              <div className="flex flex-col gap-1">
                {VALID_DISTANCES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onRoomSettings(room.track, d)}
                    className={`px-2.5 py-1.5 rounded text-xs text-left border transition-colors ${
                      room.distanceMode === d
                        ? 'bg-[#1D2738] border-amber-500/70 text-white font-medium'
                        : 'bg-[#121823] border-white/8 text-slate-400'
                    } ${isHost ? 'cursor-pointer hover:text-white' : 'cursor-default opacity-80'}`}
                  >
                    {DISTANCE_INFO[d].label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isHost ? (
            <button
              type="button"
              onClick={onStartRace}
              className="w-full py-2.5 rounded-lg bg-[#D92B2B] hover:bg-[#B91C1C] text-white font-display font-bold text-sm tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Race</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleReady(!me?.ready)}
              className={`w-full py-2.5 rounded-lg font-display font-bold text-sm tracking-wide cursor-pointer transition-colors ${
                me?.ready
                  ? 'bg-[#1F2937] text-slate-200 border border-white/15 hover:bg-[#2A3648]'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {me?.ready ? 'Cancel Ready' : 'Ready Up'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-start px-6 md:px-12 pt-16 pb-6">
      <div className="pointer-events-auto w-full max-w-[430px] bg-[#0B0E14]/90 border border-white/12 rounded-xl p-6 shadow-2xl">
        <div className="mb-5">
          <h1 className="font-display text-4xl font-bold text-white leading-[1.06] tracking-tight text-balance">
            Type fast. Redline every gear.
          </h1>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            Real-time multiplayer street racing where keystrokes drive engine RPM, streaks unlock tactical power-ups, and every finish posts live.
          </p>
        </div>

        {/* Driver Callsign */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
            <label htmlFor="driver-name">Driver Name</label>
            <span className="font-mono-tabular">
              {connected ? `${onlineCount} online` : 'Connecting...'}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              id="driver-name"
              type="text"
              maxLength={18}
              value={playerName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Your callsign"
              className="flex-1 bg-[#121823] border border-white/14 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={onOpenGarage}
              className="px-3.5 py-2 rounded-lg bg-[#151D2B] border border-white/12 text-xs font-medium text-slate-200 hover:bg-[#1E293B] whitespace-nowrap cursor-pointer"
            >
              Tune Car
            </button>
          </div>
        </div>

        {/* Track selector */}
        <div className="mb-4">
          <div className="text-xs text-slate-400 mb-1.5">Circuit</div>
          <div className="grid grid-cols-3 gap-1.5">
            {VALID_TRACKS.map((t) => {
              const active = selectedTrack === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => onTrackChange(t)}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                    active
                      ? 'bg-[#1B2434] border-amber-500/80 text-white'
                      : 'bg-[#121823] border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {TRACK_INFO[t].name.split(' ')[0]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Distance selector */}
        <div className="mb-5">
          <div className="text-xs text-slate-400 mb-1.5">Distance</div>
          <div className="grid grid-cols-3 gap-1.5">
            {VALID_DISTANCES.map((d) => {
              const active = selectedDistance === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDistanceChange(d)}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1B2434] border-amber-500/80 text-white'
                      : 'bg-[#121823] border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {d}m
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary race actions */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            disabled={!connected}
            onClick={onSoloRace}
            className="w-full py-2.5 rounded-lg bg-[#D92B2B] hover:bg-[#B91C1C] disabled:opacity-50 text-white font-display font-bold text-sm tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start Race Now</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!connected}
              onClick={onQuickMatch}
              className="py-2 rounded-lg bg-[#161E2C] hover:bg-[#1F2A3E] border border-white/14 disabled:opacity-50 text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-amber-400" />
              <span>Quick Match</span>
            </button>
            <button
              type="button"
              disabled={!connected}
              onClick={onCreatePrivate}
              className="py-2 rounded-lg bg-[#161E2C] hover:bg-[#1F2A3E] border border-white/14 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
            >
              Create Room
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCodeInput.trim().length >= 3) {
                onJoinCode(joinCodeInput.trim());
              }
            }}
            className="flex gap-2 pt-1"
          >
            <input
              type="text"
              maxLength={4}
              value={joinCodeInput}
              onChange={(e) =>
                setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }
              placeholder="Room code"
              className="flex-1 bg-[#121823] border border-white/12 rounded-lg px-3 py-1.5 text-xs font-mono-tabular text-white uppercase placeholder:normal-case placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={!connected || joinCodeInput.length < 3}
              className="px-4 py-1.5 rounded-lg border border-white/14 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              Join
            </button>
          </form>

          {roomError && (
            <div className="text-xs text-red-400 pt-1">{roomError}</div>
          )}
        </div>
      </div>
    </div>
  );
};

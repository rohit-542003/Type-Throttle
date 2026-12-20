import React from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import { DISTANCE_INFO, RoomState, TRACK_INFO } from '../shared/types';

interface ResultsOverlayProps {
  room: RoomState;
  playerId: string;
  myWpm: number;
  myAccuracy: number;
  myTopSpeed: number;
  myBestStreak: number;
  onRematch: () => void;
  onOpenLeaderboard: () => void;
  onExit: () => void;
}

function fmtTime(ms: number | null): string {
  if (!ms) return '—';
  return `${(ms / 1000).toFixed(2)}s`;
}

export const ResultsOverlay: React.FC<ResultsOverlayProps> = ({
  room,
  playerId,
  myWpm,
  myAccuracy,
  myTopSpeed,
  myBestStreak,
  onRematch,
  onOpenLeaderboard,
  onExit,
}) => {
  const sorted = [...room.players].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.distance - a.distance;
  });

  const myRank = Math.max(1, sorted.findIndex((p) => p.id === playerId) + 1);
  const myPlayer = sorted.find((p) => p.id === playerId);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#070A10]/76 p-4">
      <div className="w-full max-w-[680px] bg-[#0F141E] border border-white/12 rounded-xl p-6 shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4 mb-5">
          <div>
            <div className="text-xs text-slate-400">
              {TRACK_INFO[room.track].name} · {DISTANCE_INFO[room.distanceMode].label}
            </div>
            <h2 className="font-display text-3xl font-bold text-white mt-0.5">
              Finished #{myRank} of {room.players.length}
            </h2>
          </div>
          <div className="text-right font-mono-tabular">
            <div className="text-xs text-slate-400">Finish Time</div>
            <div className="font-display text-2xl font-bold text-amber-400">
              {fmtTime(myPlayer?.finishTimeMs ?? null)}
            </div>
          </div>
        </div>

        {/* Telemetry strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          <div className="bg-[#141B27] border border-white/8 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Avg Speed</div>
            <div className="font-display text-xl font-bold text-white font-mono-tabular mt-0.5">
              {Math.round(myWpm)} <span className="text-xs font-normal text-slate-400">WPM</span>
            </div>
          </div>
          <div className="bg-[#141B27] border border-white/8 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Accuracy</div>
            <div className="font-display text-xl font-bold text-emerald-400 font-mono-tabular mt-0.5">
              {Math.round(myAccuracy)}%
            </div>
          </div>
          <div className="bg-[#141B27] border border-white/8 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Top Speed</div>
            <div className="font-display text-xl font-bold text-white font-mono-tabular mt-0.5">
              {Math.round(myTopSpeed)} <span className="text-xs font-normal text-slate-400">km/h</span>
            </div>
          </div>
          <div className="bg-[#141B27] border border-white/8 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">Best Streak</div>
            <div className="font-display text-xl font-bold text-amber-400 font-mono-tabular mt-0.5">
              {myBestStreak}
            </div>
          </div>
        </div>

        {/* Standings table */}
        <div className="border border-white/10 rounded-lg overflow-hidden mb-6">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#131A26] text-[11px] text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2 px-4 w-12">Pos</th>
                <th className="py-2 px-3">Driver</th>
                <th className="py-2 px-3 text-right">WPM</th>
                <th className="py-2 px-4 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {sorted.map((p, i) => {
                const isMe = p.id === playerId;
                return (
                  <tr key={p.id} className={isMe ? 'bg-amber-500/8' : ''}>
                    <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-200">
                      #{i + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                          style={{ backgroundColor: p.car.paintHex }}
                        />
                        <span className={isMe ? 'text-white font-semibold' : 'text-slate-300'}>
                          {p.name}
                        </span>
                        {p.isBot && (
                          <span className="text-[10px] text-slate-500">PACER</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-200">
                      {Math.round(isMe ? myWpm : p.wpm)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-300">
                      {p.finished ? fmtTime(p.finishTimeMs) : `${Math.round(p.distance)}m`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="px-4 py-2 rounded-lg border border-white/14 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            Back to Lobby
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="px-4 py-2 rounded-lg bg-[#161E2C] hover:bg-[#1F2A3E] border border-white/14 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>Leaderboard</span>
            </button>
            <button
              type="button"
              onClick={onRematch}
              className="px-5 py-2 rounded-lg bg-[#D92B2B] hover:bg-[#B91C1C] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Race Again</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

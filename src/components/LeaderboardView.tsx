import React, { useMemo, useState } from 'react';
import { Trophy, X } from 'lucide-react';
import {
  CHASSIS_INFO,
  DISTANCE_INFO,
  DistanceMode,
  LeaderboardEntry,
  TRACK_INFO,
  TrackId,
  VALID_DISTANCES,
  VALID_TRACKS,
} from '../shared/types';

interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  playerName: string;
  onlineCount: number;
  onClose: () => void;
  onStartRace: () => void;
}

function formatTime(ms: number): string {
  const sec = ms / 1000;
  return `${sec.toFixed(2)}s`;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  entries,
  playerName,
  onlineCount,
  onClose,
  onStartRace,
}) => {
  const [trackFilter, setTrackFilter] = useState<'all' | TrackId>('all');
  const [distFilter, setDistFilter] = useState<0 | DistanceMode>(0);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (trackFilter !== 'all' && e.track !== trackFilter) return false;
      if (distFilter !== 0 && e.distanceMode !== distFilter) return false;
      return true;
    });
  }, [entries, trackFilter, distFilter]);

  const personalBest = useMemo(() => {
    const mine = entries.filter(
      (e) => e.playerName.toLowerCase() === playerName.trim().toLowerCase()
    );
    if (mine.length === 0) return null;
    return mine.reduce((best, cur) => (cur.wpm > best.wpm ? cur : best), mine[0]);
  }, [entries, playerName]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#070A10]/78 p-4">
      <div className="w-full max-w-[920px] max-h-[82vh] bg-[#0F141E] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              Global Leaderboard
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live standings · {onlineCount} driver{onlineCount === 1 ? '' : 's'} connected
              {personalBest ? ` · Your best: ${personalBest.wpm} WPM` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="w-9 h-9 rounded-lg border border-white/12 flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-white/8 bg-[#0B0F17]">
          <div className="flex items-center gap-1 p-1 bg-[#141A26] rounded-lg">
            <button
              type="button"
              onClick={() => setTrackFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                trackFilter === 'all' ? 'bg-[#253044] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              All Tracks
            </button>
            {VALID_TRACKS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTrackFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  trackFilter === t ? 'bg-[#253044] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {TRACK_INFO[t].name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#141A26] rounded-lg">
            <button
              type="button"
              onClick={() => setDistFilter(0)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                distFilter === 0 ? 'bg-[#253044] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            {VALID_DISTANCES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDistFilter(d)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  distFilter === d ? 'bg-[#253044] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {d}m
              </button>
            ))}
          </div>
        </div>

        {/* Table body */}
        <div className="flex-1 overflow-y-auto custom-scroll">
          {filtered.length === 0 ? (
            <div className="py-16 px-6 flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-slate-400">
                <Trophy className="w-5 h-5" />
              </div>
              <div className="font-display text-lg font-semibold text-white">
                No recorded finishes yet
              </div>
              <p className="text-sm text-slate-400 max-w-sm">
                Complete a race to claim the top spot. Every finished run updates live for all connected drivers.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartRace();
                }}
                className="mt-2 px-5 py-2 rounded-lg bg-[#D92B2B] hover:bg-[#B91C1C] text-xs font-semibold text-white cursor-pointer"
              >
                Race Now
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#111722] border-b border-white/10 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="py-2.5 px-6 w-14">Rank</th>
                  <th className="py-2.5 px-3">Driver</th>
                  <th className="py-2.5 px-3">Track</th>
                  <th className="py-2.5 px-3 text-right">WPM</th>
                  <th className="py-2.5 px-3 text-right">Accuracy</th>
                  <th className="py-2.5 px-3 text-right">Top Speed</th>
                  <th className="py-2.5 px-6 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-sm">
                {filtered.map((entry, idx) => {
                  const isMe = entry.playerName.toLowerCase() === playerName.trim().toLowerCase();
                  return (
                    <tr
                      key={entry.id}
                      className={isMe ? 'bg-amber-500/8' : 'hover:bg-white/[0.03]'}
                    >
                      <td className="py-3 px-6 font-mono-tabular font-semibold text-slate-300">
                        {idx === 0 ? (
                          <span className="text-amber-400">#1</span>
                        ) : idx === 1 ? (
                          <span className="text-slate-200">#2</span>
                        ) : idx === 2 ? (
                          <span className="text-amber-700">#3</span>
                        ) : (
                          `#${idx + 1}`
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                            style={{ backgroundColor: entry.paintHex }}
                          />
                          <div className="min-w-0">
                            <div className="text-white font-medium truncate">
                              {entry.playerName}
                              {isMe && (
                                <span className="text-[11px] text-amber-400 font-normal ml-1.5">
                                  you
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {CHASSIS_INFO[entry.chassis]?.label ?? 'GT Coupe'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                        {TRACK_INFO[entry.track]?.name ?? entry.track} ·{' '}
                        <span className="text-slate-400">
                          {DISTANCE_INFO[entry.distanceMode]?.label.split(' ')[0] ?? `${entry.distanceMode}m`}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-white">
                        {entry.wpm}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-300">
                        {entry.accuracy}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-300">
                        {entry.topSpeedKmh} km/h
                      </td>
                      <td className="py-3 px-6 text-right font-mono-tabular text-slate-200">
                        {formatTime(entry.finishTimeMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

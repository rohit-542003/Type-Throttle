import React from 'react';

interface TachometerProps {
  rpm: number; // 1000..9000
  speedKmh: number;
  gear: number; // 1..6
  wpm: number;
  nitro: boolean;
  slowed: boolean;
}

export const Tachometer: React.FC<TachometerProps> = ({
  rpm,
  speedKmh,
  gear,
  wpm,
  nitro,
  slowed,
}) => {
  const clampedRpm = Math.max(1000, Math.min(9000, rpm));
  const norm = (clampedRpm - 1000) / 8000; // 0..1

  // Arc math: 225deg to -45deg (270deg sweep)
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const arcLen = circumference * (220 / 360);
  const fillLen = arcLen * norm;

  const arcColor = slowed
    ? '#EF4444'
    : nitro
    ? '#06B6D4'
    : norm > 0.82
    ? '#EF4444'
    : norm > 0.58
    ? '#F59E0B'
    : '#E2E8F0';

  const shiftLights = 8;
  const activeLights = Math.round(norm * shiftLights);

  return (
    <div className="flex flex-col items-center shrink-0 w-[168px] px-2">
      {/* Shift-light LED strip */}
      <div className="flex items-center gap-1 mb-1">
        {Array.from({ length: shiftLights }).map((_, i) => {
          const lit = i < activeLights;
          const color = i >= 6 ? '#EF4444' : i >= 4 ? '#F59E0B' : '#10B981';
          return (
            <span
              key={i}
              className="w-3 h-1.5 rounded-[1px] transition-colors duration-75"
              style={{
                backgroundColor: lit ? color : 'rgba(148,163,184,0.18)',
              }}
            />
          );
        })}
      </div>

      {/* Arc RPM gauge */}
      <div className="relative w-[134px] h-[106px] flex items-center justify-center">
        <svg viewBox="0 0 128 112" className="w-full h-full overflow-visible">
          <g transform="translate(64,66) rotate(160)">
            {/* Track arc */}
            <circle
              r={radius}
              cx={0}
              cy={0}
              fill="none"
              stroke="rgba(148,163,184,0.18)"
              strokeWidth="8"
              strokeLinecap="butt"
              strokeDasharray={`${arcLen} ${circumference}`}
            />
            {/* Redline zone tick */}
            <circle
              r={radius}
              cx={0}
              cy={0}
              fill="none"
              stroke="rgba(239,68,68,0.45)"
              strokeWidth="8"
              strokeDasharray={`${arcLen * 0.18} ${circumference}`}
              strokeDashoffset={-arcLen * 0.82}
            />
            {/* Active RPM sweep */}
            <circle
              r={radius}
              cx={0}
              cy={0}
              fill="none"
              stroke={arcColor}
              strokeWidth="8"
              strokeLinecap="butt"
              strokeDasharray={`${fillLen} ${circumference}`}
              style={{ transition: 'stroke-dasharray 70ms linear, stroke 120ms ease' }}
            />
          </g>
        </svg>

        {/* Center digital telemetry */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-5">
          <div className="flex items-baseline gap-1">
            <span className="font-display text-3xl font-bold leading-none text-white tabular-nums">
              {Math.round(speedKmh)}
            </span>
            <span className="text-[10px] font-medium tracking-wider text-slate-400">
              KM/H
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-tabular text-slate-300">
            <span
              className="px-1.5 py-0.5 font-display font-bold text-xs rounded-[3px] leading-none"
              style={{
                backgroundColor: slowed
                  ? 'rgba(239,68,68,0.22)'
                  : nitro
                  ? 'rgba(6,182,212,0.22)'
                  : 'rgba(245,158,11,0.18)',
                color: slowed ? '#FCA5A5' : nitro ? '#67E8F9' : '#FCD34D',
              }}
            >
              G{gear}
            </span>
            <span>{(clampedRpm / 1000).toFixed(1)}k RPM</span>
          </div>
        </div>
      </div>

      {/* WPM readout */}
      <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 mt-0.5 font-mono-tabular">
        <span className="text-slate-100 font-semibold">{Math.round(wpm)}</span>
        <span>WPM</span>
      </div>
    </div>
  );
};

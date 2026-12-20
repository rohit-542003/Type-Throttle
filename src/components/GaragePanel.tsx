import React, { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  CHASSIS_INFO,
  CarChassis,
  CarConfig,
  DEFAULT_CAR,
  FLAME_HEX,
  FlameColor,
  LiveryStripe,
  PAINT_SWATCHES,
  PaintFinish,
  RIM_HEX,
  RimFinish,
  SpoilerStyle,
  VALID_CHASSIS,
  VALID_FINISHES,
  VALID_FLAMES,
  VALID_RIMS,
  VALID_SPOILERS,
  VALID_STRIPES,
} from '../shared/types';

interface GaragePanelProps {
  car: CarConfig;
  onChange: (next: CarConfig) => void;
  onDone: () => void;
}

type GarageTab = 'body' | 'paint' | 'aero' | 'details';

export const GaragePanel: React.FC<GaragePanelProps> = ({ car, onChange, onDone }) => {
  const [tab, setTab] = useState<GarageTab>('paint');
  const [collapsed, setCollapsed] = useState(false);

  const update = <K extends keyof CarConfig>(key: K, value: CarConfig[K]) => {
    onChange({ ...car, [key]: value });
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-4 pb-4">
      {/* Subtle drag hint above dock */}
      {!collapsed && (
        <div className="text-[11px] text-slate-200/80 mb-2 bg-[#0B0E14]/75 px-3 py-1 rounded border border-white/10">
          Drag viewport to rotate car
        </div>
      )}

      {/* Collapse toggle tab */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#0B0E14]/92 border border-b-0 border-white/12 text-xs text-slate-300 hover:text-white cursor-pointer"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>{collapsed ? 'Show Customizer' : 'Hide Customizer'}</span>
      </button>

      {!collapsed && (
        <div className="pointer-events-auto w-full max-w-[920px] bg-[#0B0E14]/94 border border-white/12 rounded-xl p-4 shadow-2xl">
          {/* Tab header & Done CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3.5">
            <div className="flex items-center gap-1 bg-[#131924] p-1 rounded-lg">
              {(
                [
                  { id: 'body', label: 'Chassis' },
                  { id: 'paint', label: 'Paint & Livery' },
                  { id: 'aero', label: 'Aero & Wheels' },
                  { id: 'details', label: 'Exhaust & No.' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    tab === t.id
                      ? 'bg-[#222B3C] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...DEFAULT_CAR })}
                className="px-3 py-1.5 rounded-lg border border-white/12 text-xs text-slate-300 hover:text-white hover:bg-white/5 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={onDone}
                className="px-4 py-1.5 rounded-lg bg-[#D92B2B] hover:bg-[#B91C1C] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                Save & Back
              </button>
            </div>
          </div>

          {/* Tab content */}
          {tab === 'body' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {VALID_CHASSIS.map((id: CarChassis) => {
                const active = car.chassis === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => update('chassis', id)}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#192233] border-amber-500/70 text-white'
                        : 'bg-[#121823] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="font-display font-semibold text-base">{CHASSIS_INFO[id].label}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{CHASSIS_INFO[id].desc}</div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'paint' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-6">
                <div className="text-xs text-slate-400 mb-2">Body Color</div>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                  {PAINT_SWATCHES.map((sw) => {
                    const active = car.paintHex.toUpperCase() === sw.hex.toUpperCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() =>
                          onChange({ ...car, paintHex: sw.hex, stripeHex: sw.stripe })
                        }
                        className={`h-9 rounded-md border-2 transition-transform cursor-pointer ${
                          active ? 'border-white scale-105' : 'border-white/15 hover:border-white/40'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-3">
                <div className="text-xs text-slate-400 mb-2">Finish</div>
                <div className="flex gap-1.5">
                  {VALID_FINISHES.map((f: PaintFinish) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => update('paintFinish', f)}
                      className={`flex-1 py-2 px-2 rounded-md border text-xs capitalize cursor-pointer ${
                        car.paintFinish === f
                          ? 'bg-[#1E2738] border-amber-500/70 text-white font-medium'
                          : 'bg-[#121823] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-3">
                <div className="text-xs text-slate-400 mb-2">Racing Stripe</div>
                <div className="flex gap-1.5">
                  {VALID_STRIPES.map((st: LiveryStripe) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => update('stripe', st)}
                      className={`flex-1 py-2 px-1.5 rounded-md border text-xs capitalize cursor-pointer ${
                        car.stripe === st
                          ? 'bg-[#1E2738] border-amber-500/70 text-white font-medium'
                          : 'bg-[#121823] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'aero' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-slate-400 mb-2">Rear Wing / Spoiler</div>
                <div className="grid grid-cols-4 gap-2">
                  {VALID_SPOILERS.map((sp: SpoilerStyle) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => update('spoiler', sp)}
                      className={`py-2.5 px-2 rounded-md border text-xs capitalize cursor-pointer ${
                        car.spoiler === sp
                          ? 'bg-[#1E2738] border-amber-500/70 text-white font-medium'
                          : 'bg-[#121823] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {sp === 'gt' ? 'GT Wing' : sp === 'aero' ? 'Aero' : sp}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400 mb-2">Wheel Rim Finish</div>
                <div className="grid grid-cols-4 gap-2">
                  {VALID_RIMS.map((rm: RimFinish) => (
                    <button
                      key={rm}
                      type="button"
                      onClick={() => update('rimFinish', rm)}
                      className={`py-2 px-2 rounded-md border text-xs capitalize flex items-center justify-center gap-1.5 cursor-pointer ${
                        car.rimFinish === rm
                          ? 'bg-[#1E2738] border-amber-500/70 text-white font-medium'
                          : 'bg-[#121823] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: RIM_HEX[rm].color }}
                      />
                      <span>{rm}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'details' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div>
                <div className="text-xs text-slate-400 mb-2">Exhaust Flame Tint</div>
                <div className="grid grid-cols-4 gap-2">
                  {VALID_FLAMES.map((fl: FlameColor) => (
                    <button
                      key={fl}
                      type="button"
                      onClick={() => update('flameColor', fl)}
                      className={`py-2 px-2 rounded-md border text-xs capitalize flex items-center justify-center gap-1.5 cursor-pointer ${
                        car.flameColor === fl
                          ? 'bg-[#1E2738] border-amber-500/70 text-white font-medium'
                          : 'bg-[#121823] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: FLAME_HEX[fl] }}
                      />
                      <span>{fl}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400 mb-2">Racing Number (01–99)</div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={car.number}
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '').slice(0, 2);
                      update('number', clean || '01');
                    }}
                    className="w-24 bg-[#121823] border border-white/15 rounded-md px-3 py-2 text-sm font-mono-tabular text-white text-center focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-xs text-slate-400">
                    Shown on your rear bumper plate in multiplayer races
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

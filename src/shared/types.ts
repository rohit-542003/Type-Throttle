export type CarChassis = 'gt' | 'formula' | 'hyper';
export type PaintFinish = 'metallic' | 'matte' | 'pearl';
export type LiveryStripe = 'none' | 'center' | 'side' | 'offset';
export type SpoilerStyle = 'none' | 'lip' | 'gt' | 'aero';
export type RimFinish = 'silver' | 'bronze' | 'gunmetal' | 'gold';
export type FlameColor = 'amber' | 'cyan' | 'emerald' | 'violet';

export interface CarConfig {
  chassis: CarChassis;
  paintHex: string;
  paintFinish: PaintFinish;
  stripe: LiveryStripe;
  stripeHex: string;
  spoiler: SpoilerStyle;
  rimFinish: RimFinish;
  flameColor: FlameColor;
  number: string; // "01" - "99"
}

export type TrackId = 'coastal' | 'alpine' | 'night';
export type DistanceMode = 250 | 450 | 700;
export type PowerUpType = 'nitro' | 'shield' | 'emp' | 'overdrive';
export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export interface PaintSwatch {
  name: string;
  hex: string;
  stripe: string;
}

export const PAINT_SWATCHES: PaintSwatch[] = [
  { name: 'Rosso Corsa', hex: '#D92B2B', stripe: '#F8FAFC' },
  { name: 'Riviera Blue', hex: '#0E7FD9', stripe: '#F8FAFC' },
  { name: 'Racing Green', hex: '#136B4B', stripe: '#EAB308' },
  { name: 'Solar Amber', hex: '#E58E12', stripe: '#111827' },
  { name: 'Glacier White', hex: '#E9EEF4', stripe: '#D92B2B' },
  { name: 'Carbon Slate', hex: '#262C38', stripe: '#F59E0B' },
  { name: 'Titanium', hex: '#8A94A6', stripe: '#06B6D4' },
  { name: 'Burgundy', hex: '#7A1C32', stripe: '#E5C07B' },
];

export const CHASSIS_INFO: Record<CarChassis, { label: string; desc: string }> = {
  gt: { label: 'GT Coupe', desc: 'Widebody endurance racer' },
  formula: { label: 'Open-Wheel', desc: 'Low-drag formula chassis' },
  hyper: { label: 'Hyper Wedge', desc: 'Mid-engine aero silhouette' },
};

export const TRACK_INFO: Record<
  TrackId,
  {
    name: string;
    subtitle: string;
    accentHex: string;
    skyTop: string;
    skyBottom: string;
    fogColor: string;
    fogDensity: number;
    sunColor: string;
    sunIntensity: number;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    terrainColor: string;
    asphaltBase: string;
  }
> = {
  coastal: {
    name: 'Pacific Coast',
    subtitle: 'Golden hour cliffs & sea breeze',
    accentHex: '#F59E0B',
    skyTop: '#23406E',
    skyBottom: '#E99B63',
    fogColor: '#C88D68',
    fogDensity: 0.0042,
    sunColor: '#FFE0B2',
    sunIntensity: 2.3,
    hemiSky: '#7EB3E6',
    hemiGround: '#5C4432',
    hemiIntensity: 1.0,
    terrainColor: '#6E5B45',
    asphaltBase: '#282C34',
  },
  alpine: {
    name: 'Stelvio Pass',
    subtitle: 'Crisp altitude & pine apexes',
    accentHex: '#38BDF8',
    skyTop: '#2C63A3',
    skyBottom: '#BFD9F2',
    fogColor: '#A9CBE8',
    fogDensity: 0.0038,
    sunColor: '#FFF5E0',
    sunIntensity: 2.4,
    hemiSky: '#9DC4F0',
    hemiGround: '#3E5238',
    hemiIntensity: 1.1,
    terrainColor: '#3D593A',
    asphaltBase: '#2E323A',
  },
  night: {
    name: 'Bayshore Night',
    subtitle: 'Floodlit expressway & skyline',
    accentHex: '#06B6D4',
    skyTop: '#070B14',
    skyBottom: '#1C2A44',
    fogColor: '#131C2E',
    fogDensity: 0.0052,
    sunColor: '#9CC4F5',
    sunIntensity: 1.4,
    hemiSky: '#3A5A8C',
    hemiGround: '#1A1F2B',
    hemiIntensity: 0.9,
    terrainColor: '#181E2A',
    asphaltBase: '#1C2029',
  },
};

export const DISTANCE_INFO: Record<DistanceMode, { label: string; wordsCount: number }> = {
  250: { label: '250m Sprint', wordsCount: 28 },
  450: { label: '450m Circuit', wordsCount: 48 },
  700: { label: '700m Grand Prix', wordsCount: 74 },
};

export const POWERUP_INFO: Record<
  PowerUpType,
  { label: string; streakReq: number; durationMs: number; color: string; shortDesc: string }
> = {
  nitro: {
    label: 'Nitro Surge',
    streakReq: 3,
    durationMs: 4000,
    color: '#F59E0B',
    shortDesc: '+95 km/h burst',
  },
  shield: {
    label: 'Aero Shield',
    streakReq: 6,
    durationMs: 6500,
    color: '#06B6D4',
    shortDesc: 'Blocks EMP & +18% accel',
  },
  emp: {
    label: 'EMP Pulse',
    streakReq: 9,
    durationMs: 3200,
    color: '#EF4444',
    shortDesc: 'Slows leaders ahead',
  },
  overdrive: {
    label: 'Overdrive',
    streakReq: 12,
    durationMs: 5000,
    color: '#10B981',
    shortDesc: '2x RPM torque boost',
  },
};

export const FLAME_HEX: Record<FlameColor, string> = {
  amber: '#FF8C1A',
  cyan: '#06D6F0',
  emerald: '#10E896',
  violet: '#A855F7',
};

export const RIM_HEX: Record<RimFinish, { color: string; metalness: number; roughness: number }> = {
  silver: { color: '#CBD5E1', metalness: 0.92, roughness: 0.2 },
  bronze: { color: '#9C6B3B', metalness: 0.85, roughness: 0.28 },
  gunmetal: { color: '#3F4652', metalness: 0.88, roughness: 0.26 },
  gold: { color: '#D4AF37', metalness: 0.94, roughness: 0.2 },
};

export const DEFAULT_CAR: CarConfig = {
  chassis: 'gt',
  paintHex: '#D92B2B',
  paintFinish: 'metallic',
  stripe: 'center',
  stripeHex: '#F8FAFC',
  spoiler: 'gt',
  rimFinish: 'silver',
  flameColor: 'amber',
  number: '07',
};

export interface PlayerPublicState {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  ready: boolean;
  lane: number; // 0..3
  car: CarConfig;
  distance: number; // meters
  speedKmh: number;
  rpm: number; // 1000..9000
  gear: number; // 1..6
  wpm: number;
  accuracy: number;
  streak: number;
  wordsTyped: number;
  finished: boolean;
  finishTimeMs: number | null;
  placement: number; // 1..N
  topSpeedKmh: number;
  activePowerUp: PowerUpType | null;
  empSlowedUntil: number; // server timestamp ms
  shieldUntil: number;
  nitroUntil: number;
  overdriveUntil: number;
}

export interface RoomState {
  code: string;
  isSolo: boolean;
  track: TrackId;
  distanceMode: DistanceMode;
  phase: RoomPhase;
  countdownEndsAt: number | null;
  raceStartedAt: number | null;
  words: string[];
  players: PlayerPublicState[];
  serverTime: number;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  wpm: number;
  accuracy: number;
  finishTimeMs: number;
  topSpeedKmh: number;
  track: TrackId;
  distanceMode: DistanceMode;
  chassis: CarChassis;
  paintHex: string;
  createdAt: number;
}

export interface RaceEventNotice {
  id: string;
  text: string;
  tone: 'amber' | 'cyan' | 'red' | 'emerald';
  createdAt: number;
}

export type ClientMessage =
  | { type: 'hello'; name: string; car: CarConfig }
  | { type: 'car:update'; car: CarConfig }
  | { type: 'name:update'; name: string }
  | { type: 'room:quick'; track: TrackId; distanceMode: DistanceMode }
  | { type: 'room:create'; track: TrackId; distanceMode: DistanceMode; isSolo?: boolean }
  | { type: 'room:join'; code: string }
  | { type: 'room:leave' }
  | { type: 'room:ready'; ready: boolean }
  | { type: 'room:settings'; track: TrackId; distanceMode: DistanceMode }
  | { type: 'room:addBot' }
  | { type: 'room:removeBots' }
  | { type: 'room:start' }
  | { type: 'room:rematch' }
  | {
      type: 'race:telemetry';
      distance: number;
      speedKmh: number;
      rpm: number;
      gear: number;
      wpm: number;
      accuracy: number;
      streak: number;
      wordsTyped: number;
      topSpeedKmh: number;
      finished: boolean;
      finishTimeMs: number | null;
    }
  | { type: 'powerup:activate'; powerUp: PowerUpType }
  | { type: 'leaderboard:get' };

export type ServerMessage =
  | { type: 'welcome'; playerId: string; onlineCount: number; leaderboard: LeaderboardEntry[] }
  | { type: 'online:count'; count: number }
  | { type: 'room:state'; room: RoomState }
  | { type: 'room:left' }
  | { type: 'room:error'; message: string }
  | { type: 'race:event'; notice: RaceEventNotice }
  | { type: 'emp:hit'; fromName: string; durationMs: number }
  | { type: 'leaderboard:updated'; leaderboard: LeaderboardEntry[] };

export const VALID_CHASSIS: CarChassis[] = ['gt', 'formula', 'hyper'];
export const VALID_FINISHES: PaintFinish[] = ['metallic', 'matte', 'pearl'];
export const VALID_STRIPES: LiveryStripe[] = ['none', 'center', 'side', 'offset'];
export const VALID_SPOILERS: SpoilerStyle[] = ['none', 'lip', 'gt', 'aero'];
export const VALID_RIMS: RimFinish[] = ['silver', 'bronze', 'gunmetal', 'gold'];
export const VALID_FLAMES: FlameColor[] = ['amber', 'cyan', 'emerald', 'violet'];
export const VALID_TRACKS: TrackId[] = ['coastal', 'alpine', 'night'];
export const VALID_DISTANCES: DistanceMode[] = [250, 450, 700];
export const VALID_POWERUPS: PowerUpType[] = ['nitro', 'shield', 'emp', 'overdrive'];

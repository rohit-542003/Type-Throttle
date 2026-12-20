// Curated motorsport & velocity vocabulary organized by RPM / gear intensity

const GEAR_LOW_WORDS = [
  'apex', 'gear', 'grip', 'laps', 'fuel', 'line', 'race', 'rev', 'spin', 'turn',
  'curb', 'fast', 'idle', 'tire', 'trim', 'cam', 'coil', 'dash', 'drag', 'flag',
  'grid', 'hood', 'jump', 'lane', 'lock', 'mark', 'pace', 'peak', 'pits', 'port',
  'pull', 'push', 'ramp', 'road', 'roll', 'rush', 'seat', 'slip', 'snap', 'spur',
  'tank', 'tear', 'vent', 'wave', 'wing', 'zoom', 'bolt', 'cast', 'drop', 'edge',
  'flow', 'form', 'gain', 'heat', 'kick', 'lead', 'lift', 'loop', 'move', 'pass',
  'rack', 'rear', 'ride', 'ring', 'roar', 'rule', 'runs', 'safe', 'save', 'shift',
];

const GEAR_MID_WORDS = [
  'boost', 'brake', 'clutch', 'curve', 'draft', 'drift', 'drive', 'entry', 'flame',
  'frame', 'gears', 'launch', 'limit', 'motor', 'nitro', 'pedal', 'piston', 'power',
  'rally', 'ratio', 'razor', 'redline', 'ridge', 'sector', 'slick', 'spark', 'speed',
  'spool', 'sprint', 'stage', 'stall', 'steer', 'stoke', 'strip', 'surge', 'sweep',
  'tempo', 'throttle', 'torque', 'track', 'turbo', 'valve', 'wheel', 'wind', 'accel',
  'alloy', 'angle', 'asphalt', 'axle', 'banked', 'baffle', 'blazer', 'blower', 'camber',
  'carbon', 'chican', 'chrome', 'circuit', 'corner', 'coupe', 'crank', 'cruise', 'cutout',
  'damper', 'diesel', 'double', 'engine', 'exhaust', 'fender', 'finish', 'flying', 'forged',
];

const GEAR_HIGH_WORDS = [
  'aero', 'airflow', 'afterburn', 'alignment', 'backfire', 'baseline', 'blueprint',
  'braking', 'burnout', 'caliper', 'catalyst', 'chassis', 'cockpit', 'compound',
  'crossover', 'cylinder', 'dashboard', 'deadlock', 'decelerate', 'diffuser',
  'downforce', 'drivetrain', 'endurance', 'firewall', 'flywheel', 'formula',
  'fullspeed', 'gearbox', 'grandprix', 'hairpin', 'headlight', 'horsepower',
  'ignition', 'injection', 'intercooler', 'kickdown', 'laptime', 'limiter',
  'manifold', 'midengine', 'momentum', 'monocoque', 'motorsport', 'overdrive',
  'overtake', 'paddle', 'performer', 'polelap', 'powerband', 'pressure',
  'prototype', 'qualifying', 'racecraft', 'radiator', 'revlimit', 'roadcourse',
  'rollcage', 'rpmgauge', 'sequential', 'shortshift', 'sidepod', 'slipstream',
  'splitline', 'stabilizer', 'straight', 'supercar', 'suspension', 'tachometer',
  'telemetry', 'threshold', 'topspeed', 'traction', 'transmission', 'twinturbo',
  'undertray', 'velocity', 'venturi', 'wheelbase', 'widebody', 'windtunnel',
];

function pickClean(pool: string[], prev: string): string {
  for (let i = 0; i < 8; i++) {
    const candidate = pool[Math.floor(Math.random() * pool.length)];
    if (candidate !== prev && /^[a-z]+$/.test(candidate)) {
      return candidate;
    }
  }
  return pool[0];
}

export function generateRaceWords(count: number): string[] {
  const words: string[] = [];
  let prev = '';
  for (let i = 0; i < count; i++) {
    const progress = i / Math.max(1, count - 1);
    let word: string;
    if (progress < 0.22) {
      word = pickClean(GEAR_LOW_WORDS, prev);
    } else if (progress < 0.62) {
      const pool = Math.random() < 0.72 ? GEAR_MID_WORDS : GEAR_LOW_WORDS;
      word = pickClean(pool, prev);
    } else {
      const pool = Math.random() < 0.6 ? GEAR_HIGH_WORDS : GEAR_MID_WORDS;
      word = pickClean(pool, prev);
    }
    words.push(word);
    prev = word;
  }
  return words;
}

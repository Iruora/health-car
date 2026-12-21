import type { BodyShape, Car, CarPicture } from './model';

/**
 * Side views of the body shapes, facing right, in a 640 × 230 box with the road at y = 221.
 * Every shape puts its wheels, lamps and bonnet at the points given here, so the live effects
 * (brake lights, bonnet glow, exhaust, headlight beam) work the same whatever the make or model.
 */
export interface BodyArt {
  label: string;
  examples: string;
  /** The body outline, wheel arches included. */
  body: string;
  /** Side windows. */
  glass: string[];
  /** Door shut lines and other panel lines. */
  lines: string[];
  tail: string;
  head: string;
  wheels: [number, number];
  wheelY: number;
  /** Centre of the brake-light glow. */
  brake: [number, number];
  /** Centre of the bonnet, where engine heat shows. */
  bonnet: [number, number];
  /** Exhaust pipe. */
  exhaust: [number, number];
  /** Front of the headlamp, where the beam starts. */
  beam: [number, number];
}

const SHARED_FRONT = 'L480,103 Q542,111 588,123 Q606,129 610,146 L612,178 Q612,198 598,199 L540,199 A47 47 0 0 0 444 199 L198,199 A47 47 0 0 0 102 199';
const HEAD = 'M548,126 Q578,128 604,137 L601,147 Q574,142 546,134 Z';

export const BODIES: Record<BodyShape, BodyArt> = {
  hatchback: {
    label: 'Hatchback',
    examples: 'Fiesta, Polo, Clio, 208, Yaris',
    body: `M48,200 L46,172 Q44,150 52,138 L58,104 Q62,80 84,67 Q120,52 200,48 L330,46 Q382,46 412,57 ${SHARED_FRONT} L60,199 Q48,200 48,200 Z`,
    glass: [
      'M114,96 Q118,77 134,69 L160,63 L160,97.4 Z',
      'M172,61 Q190,57 210,55 L294,53 L294,101.4 L172,97.8 Z',
      'M306,53 L330,52 Q372,52 398,62 L452,106 L306,101.7 Z',
    ],
    lines: ['M300,102 L300,198', 'M166,98 L168,150 Q172,172 196,184', 'M456,108 L462,150 Q460,174 446,186'],
    tail: 'M52,106 Q48,126 51,148 L63,147 Q61,126 67,106 Z',
    head: HEAD,
    wheels: [150, 492],
    wheelY: 196,
    brake: [56, 128],
    bonnet: [535, 116],
    exhaust: [40, 202],
    beam: [610, 136],
  },
  saloon: {
    label: 'Saloon',
    examples: 'Corolla, 301, Mégane saloon, Jetta',
    body: `M44,199 L42,170 Q42,150 56,142 L70,124 Q110,118 150,114 L196,64 Q230,50 290,48 L360,48 Q400,50 430,64 ${SHARED_FRONT} L60,199 Z`,
    glass: ['M206,104 L222,66 Q250,56 290,54 L296,54 L296,104 Z', 'M308,104 L308,54 L360,54 Q392,56 420,68 L466,106 Z'],
    lines: ['M302,104 L302,198', 'M200,106 L200,150 Q202,172 206,184', 'M470,108 L470,150 Q468,174 450,186'],
    tail: 'M44,128 Q46,122 60,120 L72,121 L70,138 L46,140 Z',
    head: HEAD,
    wheels: [150, 492],
    wheelY: 196,
    brake: [56, 130],
    bonnet: [535, 116],
    exhaust: [40, 202],
    beam: [610, 136],
  },
  estate: {
    label: 'Estate',
    examples: 'Focus estate, 308 SW, Octavia, Passat',
    body: `M46,199 L44,170 Q44,150 50,138 L54,76 Q60,58 90,54 L330,48 Q382,48 412,58 ${SHARED_FRONT} L60,199 Z`,
    glass: ['M64,96 L66,70 Q72,62 92,60 L160,58 L160,98 Z', 'M172,58 L294,55 L294,101 L172,98 Z', 'M306,55 L330,54 Q372,54 398,64 L452,106 L306,102 Z'],
    lines: ['M300,102 L300,198', 'M166,98 L168,150 Q172,172 196,184', 'M456,108 L462,150 Q460,174 446,186'],
    tail: 'M47,100 Q45,122 48,146 L60,145 Q58,122 61,100 Z',
    head: HEAD,
    wheels: [150, 492],
    wheelY: 196,
    brake: [54, 124],
    bonnet: [535, 116],
    exhaust: [40, 202],
    beam: [610, 136],
  },
  suv: {
    label: 'SUV',
    examples: 'Kuga, 3008, Duster, Tucson, RAV4',
    body: 'M48,192 L46,150 Q46,120 54,104 L60,60 Q66,40 96,36 L340,32 Q388,34 418,48 L484,96 Q548,104 592,114 Q610,120 612,140 L612,176 Q612,192 598,192 L542,192 A50 50 0 0 0 442 192 L200,192 A50 50 0 0 0 100 192 L62,192 Z',
    glass: ['M70,90 L72,58 Q78,46 98,44 L164,42 L164,92 Z', 'M176,42 L296,40 L296,94 L176,92 Z', 'M308,40 L340,40 Q380,42 404,54 L456,96 L308,95 Z'],
    lines: ['M302,96 L302,190', 'M170,94 L170,150 Q172,170 196,178', 'M460,98 L464,140 Q462,168 446,180'],
    tail: 'M50,90 Q47,112 50,134 L62,133 Q60,112 64,90 Z',
    head: 'M552,112 Q580,114 606,124 L604,134 Q576,130 550,122 Z',
    wheels: [150, 492],
    wheelY: 192,
    brake: [56, 112],
    bonnet: [538, 106],
    exhaust: [40, 196],
    beam: [612, 128],
  },
};

export const BODY_ORDER: BodyShape[] = ['hatchback', 'saloon', 'estate', 'suv'];

export const PAINTS: { name: string; hex: string }[] = [
  { name: 'Blue', hex: '#2f5d8c' },
  { name: 'Silver', hex: '#b8bec6' },
  { name: 'White', hex: '#e9ecef' },
  { name: 'Black', hex: '#1c1f24' },
  { name: 'Red', hex: '#a3242b' },
  { name: 'Grey', hex: '#5c6570' },
  { name: 'Green', hex: '#2e6a4f' },
];

export const DEFAULT_PICTURE: CarPicture = { body: 'hatchback', paint: PAINTS[0].hex };

export function pictureOf(car: Pick<Car, 'picture'>): CarPicture {
  const p = car.picture;
  if (!p || !BODIES[p.body] || !/^#[0-9a-f]{6}$/i.test(p.paint)) return DEFAULT_PICTURE;
  return p;
}

/** Mixes two #rrggbb colours: f = 0 gives a, 1 gives b. */
export function mix(a: string, b: string, f: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return (
    '#' +
    [0, 1, 2]
      .map((i) =>
        Math.round(ch(a, i) * (1 - f) + ch(b, i) * f)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

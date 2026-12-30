// The promo video. Every cut sits on a bar of the music (130 beats per minute, so a bar is 55.4 pictures).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import points from './points.json';

export const beat = (n: number) => Math.round((n * 30 * 60) / 130);
const bar = (n: number) => beat(4 * n);
export const LENGTH = bar(26.5);
const INK = '#f1f6f8';
const TEAL = '#5fd6e0';
const LAMP = '#f2c572';
const FONT = '"Segoe UI", system-ui, sans-serif';
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
const IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);

/** From a to b between two pictures, and still before and after. */
const move = (frame: number, from: number, to: number, a: number, b: number, easing = OUT) =>
  interpolate(frame, [from, Math.max(from + 1, to)], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });

/** Shotcraft card "blur-slide": the words rise into focus one after the other. */
const Caption: React.FC<{ text: string; from: number; to: number; color?: string; accent?: string }> = ({ text, from, to, color = INK, accent }) => {
  const frame = useCurrentFrame();
  if (frame < from || frame >= to) return null;
  const leave = move(frame, to - 8, to, 1, 0, Easing.in(Easing.cubic));
  return (
    <AbsoluteFill style={{ opacity: leave }}>
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, #04070af0 0%, #04070aa8 17%, #04070a00 38%)', opacity: move(frame, from, from + 12, 0, 1) }} />
      <div style={{ position: 'absolute', left: 110, bottom: 84, width: 1700, font: `600 76px/1.16 ${FONT}`, letterSpacing: '-0.015em', color }}>
        {text.split(' ').map((word, i) => {
          const p = move(frame, from + 3.5 * i, from + 3.5 * i + 20, 0, 1, Easing.out(Easing.cubic));
          return (
            <span key={i} style={{ display: 'inline-block', marginRight: '0.26em', opacity: p, translate: `0 ${40 * (1 - p)}px`, filter: `blur(${10 * (1 - p)}px)`, color: accent && word.startsWith(accent) ? LAMP : undefined }}>
              {word}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Clip: React.FC<{ name: string; from?: number; style?: React.CSSProperties }> = ({ name, from = 0, style }) => (
  <OffthreadVideo muted src={staticFile(`${name}.mp4`)} trimBefore={from} style={{ width: 1920, height: 1080, ...style }} />
);

const Fade: React.FC<{ length: number; into?: number; outOf?: number; children: React.ReactNode }> = ({ length, into = 0, outOf = 0, children }) => {
  const frame = useCurrentFrame();
  const opacity = (into ? move(frame, 0, into, 0, 1, Easing.linear) : 1) * (outOf ? move(frame, length - outOf, length, 1, 0, Easing.linear) : 1);
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

// ---------------------------------------------------------------- the robot, joint by joint

type Joint = { id: string; name: string; from: number; to: number; size: number; rest: number; unit: string };
// The same movements as in film.js, so the numbers are the joint positions in the picture.
const JOINTS: Joint[] = [
  { id: 'yaw', name: 'Yaw', from: 10, to: 110, size: 0.5, rest: points.rest.yaw, unit: '°' },
  { id: 'pitch', name: 'Pitch', from: 55, to: 150, size: 0.42, rest: points.rest.pitch, unit: '°' },
  { id: 'insertion', name: 'Insertion', from: 95, to: 190, size: 0.06, rest: points.rest.insertion, unit: ' mm' },
  { id: 'roll', name: 'Roll', from: 120, to: 230, size: 1.6, rest: points.rest.roll, unit: '°' },
  { id: 'wrist', name: 'Wrist', from: 130, to: 237, size: 0.7, rest: points.rest.wrist_pitch, unit: '°' },
];
const LIT = [8, 58, 98, 134, 166, 999]; // when each row is the active one

const Robot: React.FC = () => {
  const frame = useCurrentFrame();
  const at = points.robot[Math.min(frame, points.robot.length - 1)] as Record<string, number[]>;
  const active = LIT.findIndex((f, i) => frame >= f && frame < LIT[i + 1]);
  // Shotcraft card "circle-match-iris": the picture flies into the entry point, and the next shot opens there.
  const [ex, ey] = at.entry;
  const zoom = move(frame, bar(4) - 18, bar(4) + 4, 1, 5, Easing.in(Easing.cubic));
  const panel = move(frame, bar(4) - 22, bar(4) - 12, 1, 0, Easing.linear);
  return (
    <AbsoluteFill style={{ background: '#07090d' }}>
      <AbsoluteFill style={{ scale: String(zoom), transformOrigin: `${ex}px ${ey}px` }}><Clip name="robot" /></AbsoluteFill>
      <AbsoluteFill style={{ opacity: panel }}>
        {active >= 0 && (() => {
          const start = LIT[active];
          const [x, y] = at[JOINTS[active].id];
          const row = 236 + active * 112 + 46;
          const draw = move(frame, start, start + 11, 0, 1);
          return (
            <svg width={1920} height={1080} style={{ position: 'absolute' }}>
              <polyline points={`${x},${y} 1368,${row} 1412,${row}`} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} fill="none" stroke={LAMP} strokeWidth={3} />
              <circle cx={x} cy={y} r={move(frame, start, start + 11, 34, 13)} fill="none" stroke={LAMP} strokeWidth={4} opacity={move(frame, start, start + 5, 0, 1)} />
              <circle cx={x} cy={y} r={5} fill={LAMP} />
            </svg>
          );
        })()}
        {JOINTS.map((j, i) => {
          const share = interpolate(frame, [j.from, j.to], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const value = j.rest + j.size * Math.sin(2 * Math.PI * share) * Math.sin(Math.PI * share);
          const shown = Math.round(j.unit === '°' ? (value * 180) / Math.PI : value * 1000);
          const p = move(frame, 2 + 3 * i, 20 + 3 * i, 0, 1);
          return (
            <div key={j.id} style={{ position: 'absolute', left: 1430, top: 236 + i * 112, width: 380, height: 92, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `2px solid ${i === active ? LAMP : '#33424e'}`, font: `600 46px ${FONT}`, fontVariantNumeric: 'tabular-nums', color: i === active ? LAMP : '#a9bac2', opacity: p, translate: `${50 * (1 - p)}px 0` }}>
              <span>{j.name}</span><span>{shown === 0 ? 0 : shown}{j.unit}</span>
            </div>
          );
        })}
      </AbsoluteFill>
      <Caption text="Drive every joint of the robot." from={beat(1)} to={bar(4) - 12} accent="joint" />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- inside the patient

const Exposure: React.FC = () => {
  const frame = useCurrentFrame();
  const torn = bar(4);
  const [ex, ey] = points.robot[points.robot.length - 1].entry;
  const iris = move(frame, 0, 20, 0, 2300, Easing.in(Easing.quad));
  const near = move(frame, bar(3), torn + 34, 1, 1.42, IN_OUT);
  return (
    <AbsoluteFill style={{ clipPath: frame < 20 ? `circle(${iris}px at ${ex}px ${ey}px)` : undefined }}>
      <AbsoluteFill style={{ scale: String(near), transformOrigin: '900px 690px' }}><Clip name="exposure" /></AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 55%, #0000 42%, #5c0a06d0 100%)', opacity: move(frame, torn, torn + 5, 0, 1) * move(frame, torn + 40, bar(6), 1, 0.6) }} />
      <Caption text="Lift the gallbladder. Open the triangle." from={24} to={bar(3) - 4} />
      <Caption text="Pull too hard, and the duct tears." from={torn + 4} to={bar(6)} color="#ffb3a8" />
    </AbsoluteFill>
  );
};

const MARKS: [keyof typeof points.landmarks, string, number, number, 'left' | 'right'][] = [
  ['sulcus', 'Rouvière’s sulcus', 600, 380, 'left'],
  ['segment4', 'Base of segment 4', 1330, 250, 'right'],
  ['fissure', 'Umbilical fissure', 1430, 400, 'right'],
  ['node', 'Cystic lymph node', 1430, 640, 'right'],
  ['duodenum', 'Duodenum', 1330, 800, 'right'],
];

const Landmarks: React.FC = () => {
  const frame = useCurrentFrame();
  const at = points.landmarks;
  const push = interpolate(frame, [0, bar(3) + 8], [1, 1.05]);
  const line = move(frame, beat(6.5), beat(9), 0, 1, IN_OUT);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ scale: String(push), transformOrigin: '1000px 600px' }}>
        <Img src={staticFile('landmarks.jpg')} style={{ width: 1920, height: 1080, filter: 'brightness(0.82)' }} />
      </AbsoluteFill>
      <Caption text="Stay above the line." from={beat(6)} to={bar(3) + 8} />
      <AbsoluteFill style={{ scale: String(push), transformOrigin: '1000px 600px' }}>
        <svg width={1920} height={1080} style={{ position: 'absolute' }}>
          <path d={`M${at.sulcus} C870,612 1020,528 ${at.segment4} S1210,532 ${at.fissure}`} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - line} opacity={line > 0 ? 1 : 0} fill="none" stroke="#7fd4ff" strokeWidth={9} strokeLinecap="round" />
          {MARKS.map(([id, , lx, ly], i) => {
            const start = beat(1 + i);
            const [x, y] = at[id];
            return (
              <g key={id} opacity={move(frame, start, start + 3, 0, 1)}>
                <line x1={x} y1={y} x2={x + (lx - x) * move(frame, start, start + 9, 0, 1)} y2={y + (ly - y) * move(frame, start, start + 9, 0, 1)} stroke={INK} strokeWidth={3} />
                <circle cx={x} cy={y} r={move(frame, start, start + 10, 46, 17)} fill="none" stroke={TEAL} strokeWidth={5} />
                <circle cx={x} cy={y} r={6} fill={INK} />
              </g>
            );
          })}
        </svg>
        {MARKS.map(([id, name, lx, ly, side], i) => {
          const start = beat(1 + i) + 5;
          const p = move(frame, start, start + 12, 0, 1);
          return (
            <div key={id} style={{ position: 'absolute', top: ly - 34, ...(side === 'right' ? { left: lx } : { right: 1920 - lx }), padding: '7px 22px 10px', background: '#071014e8', color: INK, borderRadius: 6, font: `600 38px ${FONT}`, whiteSpace: 'nowrap', opacity: p }}>{name}</div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- for whom, and the end

/** The words under the logo. The logo itself is moved by HyperFrames, in logo/. */
const Under: React.FC<{ text: string; from: number; top: number; size: number; color?: string }> = ({ text, from, top, size, color = INK }) => {
  const p = move(useCurrentFrame(), from, from + 16, 0, 1);
  return <div style={{ position: 'absolute', top, width: 1920, textAlign: 'center', font: `600 ${size}px/1.2 ${FONT}`, color, opacity: p, translate: `0 ${24 * (1 - p)}px` }}>{text}</div>;
};

const Half: React.FC<{ side: 'left' | 'right'; start: number; title: string; name: string; from: number; shift: number }> = ({ side, start, title, name, from, shift }) => {
  const frame = useCurrentFrame();
  const p = move(frame, start, start + 16, 0, 1);
  const left = side === 'left';
  const gone = move(frame, bar(3) - 11, bar(3), 0, 1, Easing.in(Easing.cubic));
  return (
    <div style={{ position: 'absolute', top: 0, left: left ? 0 : 966, width: 954, height: 1080, overflow: 'hidden', translate: `0 ${(left ? 1080 : -1080) * (1 - p)}px`, opacity: 1 - gone, scale: String(1 - 0.12 * gone), transformOrigin: left ? '100% 50%' : '0% 50%' }}>
      <Clip name={name} from={from} style={{ position: 'absolute', left: shift }} />
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, #04070af0 0%, #04070a90 20%, #04070a00 42%)' }} />
      <div style={{ position: 'absolute', left: 90, bottom: 96, font: `600 72px/1.1 ${FONT}`, letterSpacing: '-0.015em', color: INK, opacity: move(frame, start + 10, start + 24, 0, 1) }}>{title}</div>
    </div>
  );
};

const ForWhom: React.FC = () => (
  <AbsoluteFill style={{ background: '#06090c' }}>
    <Half side="left" start={0} title="For medicine." name="exposure" from={24} shift={-430} />
    <Half side="right" start={beat(2)} title="For engineering." name="robot" from={30} shift={-590} />
  </AbsoluteFill>
);

// ---------------------------------------------------------------- sound

// All effects and the music are from Mixkit. from: the picture they belong to.
const SOUNDS: { from: number; src: string; volume: number; length?: number; skip?: number }[] = [
  { from: beat(3), src: 'switch-tap', volume: 0.5 }, // the light of the logo comes on
  { from: bar(1) - 3, src: 'air-zoom-vacuum', volume: 0.3 }, // the name slides out
  { from: bar(2) - 8, src: 'sweep-scifi-fast', volume: 0.45 }, // into the room
  { from: bar(5) + 8, src: 'mech-robotic-futuristic', volume: 0.32, length: 112 }, // the arms come down
  { from: bar(5) + 144, src: 'lock-quick', volume: 0.45 }, // the instruments are in
  { from: bar(8), src: 'impact-deep-whoosh', volume: 0.5 }, // the robot, with the drop
  ...LIT.slice(1, 5).map((f) => ({ from: bar(8) + f, src: 'mech-tech-movement', volume: 0.26, length: 24 })), // the next joint
  { from: bar(12) - 14, src: 'air-zoom-vacuum', volume: 0.55 }, // into the entry point
  { from: bar(16), src: 'bass-hit-short', volume: 0.75 }, // the duct tears
  ...MARKS.map((_, i) => ({ from: bar(18) + beat(1 + i), src: 'switch-tap', volume: 0.42 - 0.03 * i })), // each landmark
  { from: bar(18) + beat(6.5), src: 'sweep-scifi-fast', volume: 0.35 }, // the line
  { from: bar(21), src: 'sweep-scifi-fast', volume: 0.45 }, // first half
  { from: bar(21) + beat(2), src: 'sweep-scifi-fast', volume: 0.45 }, // second half
  { from: bar(24), src: 'impact-deep-whoosh', volume: 0.7 }, // the name lands
  { from: bar(24) + beat(2), src: 'shimmer-sparkle-sweep', volume: 0.25 },
];
const MUSIC_FROM = Math.round((0.418 + (32 * 60) / 130) * 30); // the eighth bar of "Cat Walk"

export const Promo: React.FC<{ music: boolean }> = ({ music }) => (
  <AbsoluteFill style={{ background: '#06090c' }}>
    <Sequence name="Room" from={bar(2)} durationInFrames={bar(5) - bar(2) + 8}>
      <Fade length={bar(3)} into={9}>
        <Clip name="room" />
        <Caption text="Step into the operating room." from={10} to={bar(3) - 2} />
      </Fade>
    </Sequence>
    <Sequence name="Access" from={bar(5)} durationInFrames={bar(8) - bar(5)}>
      <Fade length={bar(3)} into={8} outOf={10}>
        <Clip name="access" />
        <Caption text="Open the way in. Dock the robot." from={14} to={bar(3)} />
      </Fade>
    </Sequence>
    <Sequence name="Logo opens" durationInFrames={bar(2) + 9}><Fade length={bar(2) + 9} outOf={9}><Clip name="intro" /><Under text="Surgical robot training simulator" from={beat(5)} top={690} size={56} color="#c3d2d8" /></Fade></Sequence>
    <Sequence name="Robot" from={bar(8)} durationInFrames={bar(4) + 14}><Robot /></Sequence>
    <Sequence name="Exposure" from={bar(12)} durationInFrames={bar(18) - bar(12)}><Fade length={bar(18) - bar(12)} outOf={8}><Exposure /></Fade></Sequence>
    <Sequence name="Landmarks" from={bar(18)} durationInFrames={bar(3) + 16}><Fade length={999} into={6}><Landmarks /></Fade></Sequence>
    <Sequence name="For whom, first half over the landmarks" from={bar(21)} durationInFrames={bar(3)}><ForWhom /></Sequence>
    <Sequence name="Logo closes" from={bar(24)}><Fade length={LENGTH - bar(24)} outOf={12}><Clip name="outro" />
        <Under text="Free and open source, for learning." from={beat(2)} top={596} size={72} />
        <Under text="Early version. Not reviewed by a surgeon. For practice only." from={beat(4)} top={866} size={40} color="#b4c5cc" />
      </Fade></Sequence>
    {music && <Audio
      src={staticFile('audio/cat-walk.mp3')}
      trimBefore={MUSIC_FROM}
      volume={(f) => 0.62 * interpolate(f, [0, 12, LENGTH - 45, LENGTH - 2], [0, 1, 1, 0], { extrapolateRight: 'clamp' })}
    />}
    {SOUNDS.map((s, i) => (
      <Sequence key={i} name={s.src} from={s.from} durationInFrames={s.length ?? 120} layout="none">
        <Audio src={staticFile(`audio/${s.src}.mp3`)} volume={(f) => s.volume * (s.length ? interpolate(f, [s.length - 10, s.length], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1)} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

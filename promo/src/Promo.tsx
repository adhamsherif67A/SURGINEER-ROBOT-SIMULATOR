// The promo video. The music has 90 beats per minute, so a beat is exactly 20 pictures and a bar is 80. Every cut and every word sits on a beat.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import points from './points.json';

const beat = (n: number) => 20 * n;
const bar = (n: number) => 80 * n;
const BLEND = 12; // each shot melts into the next one
export const LENGTH = bar(31.5);
const INK = '#f1f6f8';
const TEAL = '#5fd6e0';
const LAMP = '#f2c572';
const FONT = '"Segoe UI", system-ui, sans-serif';
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
const IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);

/** From a to b between two pictures, and still before and after. */
const move = (frame: number, from: number, to: number, a: number, b: number, easing = OUT) =>
  interpolate(frame, [from, Math.max(from + 1, to)], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });

/** One thin line of text, low on the left. It comes slowly into focus. */
const Caption: React.FC<{ text: string; from: number; to: number; color?: string; left?: number }> = ({ text, from, to, color = INK, left = 120 }) => {
  const frame = useCurrentFrame();
  if (frame < from || frame >= to) return null;
  const p = move(frame, from, from + 26, 0, 1);
  const seen = p * move(frame, to - 12, to, 1, 0, Easing.linear);
  return (
    <AbsoluteFill style={{ opacity: seen }}>
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, #04070ad0 0%, #04070a70 16%, #04070a00 34%)' }} />
      <div style={{ position: 'absolute', left, bottom: 92, display: 'flex', alignItems: 'center', gap: 34 }}>
        <div style={{ width: 2, height: 62 * p, background: TEAL }} />
        <div style={{ font: `350 58px/1.2 ${FONT}`, letterSpacing: `${0.012 + 0.03 * (1 - p)}em`, color, filter: `blur(${6 * (1 - p)}px)` }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

const Clip: React.FC<{ name: string; from?: number; style?: React.CSSProperties }> = ({ name, from = 0, style }) => (
  <OffthreadVideo muted src={staticFile(`${name}.mp4`)} trimBefore={from} style={{ width: 1920, height: 1080, ...style }} />
);

/** One shot, from one beat to another. It fades in over the shot before it and stays a moment under the next one. */
const Shot: React.FC<{ name: string; from: number; to: number; last?: boolean; children: React.ReactNode }> = ({ name, from, to, last, children }) => (
  <Sequence name={name} from={from} durationInFrames={to - from + (last ? 0 : BLEND)}><FadeIn first={from === 0}>{children}</FadeIn></Sequence>
);
const FadeIn: React.FC<{ first: boolean; children: React.ReactNode }> = ({ first, children }) => (
  <AbsoluteFill style={{ opacity: move(useCurrentFrame(), 0, first ? 36 : BLEND, 0, 1, Easing.linear) }}>{children}</AbsoluteFill>
);

// ---------------------------------------------------------------- the robot, joint by joint

type Joint = { id: string; name: string; from: number; to: number; size: number; rest: number; unit: string };
// The same movements as MOVES in film.js, so the numbers are the joint positions in the picture.
const JOINTS: Joint[] = [
  { id: 'yaw', name: 'Yaw', from: 10, to: 130, size: 0.42, rest: points.rest.yaw, unit: '°' },
  { id: 'pitch', name: 'Pitch', from: 58, to: 178, size: 0.36, rest: points.rest.pitch, unit: '°' },
  { id: 'insertion', name: 'Insertion', from: 106, to: 226, size: 0.05, rest: points.rest.insertion, unit: ' mm' },
  { id: 'roll', name: 'Roll', from: 154, to: 252, size: 1.4, rest: points.rest.roll, unit: '°' },
  { id: 'wrist', name: 'Wrist', from: 170, to: 252, size: 0.6, rest: points.rest.wrist_pitch, unit: '°' },
];
const LIT = [beat(1), beat(3.5), beat(6), beat(8), beat(10), 999]; // when each row is the active one

const Robot: React.FC = () => {
  const frame = useCurrentFrame();
  const at = points.robot[Math.min(frame, points.robot.length - 1)] as Record<string, number[]>;
  const active = LIT.findIndex((f, i) => frame >= f && frame < LIT[i + 1]);
  return (
    <AbsoluteFill>
      <Clip name="robot" />
      {active >= 0 && (() => {
        const start = LIT[active];
        const [x, y] = at[JOINTS[active].id];
        const row = 262 + active * 92 + 40;
        const draw = move(frame, start, start + 18, 0, 1);
        return (
          <svg width={1920} height={1080} style={{ position: 'absolute' }}>
            <polyline points={`${x},${y} 1400,${row} 1446,${row}`} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} fill="none" stroke={LAMP} strokeWidth={1.8} opacity={0.9} />
            <circle cx={x} cy={y} r={move(frame, start, start + 18, 30, 12)} fill="none" stroke={LAMP} strokeWidth={2} opacity={draw} />
            <circle cx={x} cy={y} r={3.5} fill={LAMP} />
          </svg>
        );
      })()}
      {JOINTS.map((j, i) => {
        const share = interpolate(frame, [j.from, j.to], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        const value = j.rest + j.size * Math.sin(2 * Math.PI * share) * Math.sin(Math.PI * share);
        const shown = Math.round(j.unit === '°' ? (value * 180) / Math.PI : value * 1000);
        const p = move(frame, 6 + 5 * i, 34 + 5 * i, 0, 1);
        return (
          <div key={j.id} style={{ position: 'absolute', left: 1462, top: 262 + i * 92, width: 330, height: 76, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${i === active ? LAMP : '#2b3943'}`, font: `350 38px ${FONT}`, letterSpacing: '0.01em', fontVariantNumeric: 'tabular-nums', color: i === active ? LAMP : '#93a6af', opacity: p }}>
            <span>{j.name}</span><span>{shown === 0 ? 0 : shown}{j.unit}</span>
          </div>
        );
      })}
      <Caption text="Move it joint by joint." from={beat(1)} to={bar(3)} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- inside the patient

const TEAR = bar(3.5); // picture 280 of the shot

const Exposure: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Clip name="exposure" />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 55%, #0000 45%, #4a0805b0 100%)', opacity: move(frame, TEAR, TEAR + 6, 0, 1) * move(frame, TEAR + 40, bar(5), 1, 0.5) }} />
      <Caption text="Lift the gallbladder. Open the triangle." from={beat(2)} to={bar(3)} />
      <Caption text="Pull too hard, and the duct tears." from={TEAR + 10} to={bar(5)} color="#ffc2b8" />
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
  const push = interpolate(frame, [0, bar(2.5) + BLEND], [1, 1.06]);
  const line = move(frame, beat(6), beat(8), 0, 1, IN_OUT);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ scale: String(push), transformOrigin: '1000px 600px' }}>
        <Img src={staticFile('landmarks.jpg')} style={{ width: 1920, height: 1080, filter: 'brightness(0.8)' }} />
      </AbsoluteFill>
      <Caption text="Stay above the line." from={beat(6)} to={bar(2.5)} />
      <AbsoluteFill style={{ scale: String(push), transformOrigin: '1000px 600px' }}>
        <svg width={1920} height={1080} style={{ position: 'absolute' }}>
          <path d={`M${at.sulcus} C870,612 1020,528 ${at.segment4} S1210,532 ${at.fissure}`} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - line} opacity={line > 0 ? 1 : 0} fill="none" stroke="#7fd4ff" strokeWidth={5} strokeLinecap="round" />
          {MARKS.map(([id, , lx, ly], i) => {
            const start = beat(1 + i);
            const [x, y] = at[id];
            const p = move(frame, start, start + 16, 0, 1);
            return (
              <g key={id} opacity={p}>
                <line x1={x} y1={y} x2={x + (lx - x) * p} y2={y + (ly - y) * p} stroke={INK} strokeWidth={1.8} />
                <circle cx={x} cy={y} r={30 - 18 * p} fill="none" stroke={TEAL} strokeWidth={2.5} />
                <circle cx={x} cy={y} r={4} fill={INK} />
              </g>
            );
          })}
        </svg>
        {MARKS.map(([id, name, lx, ly, side], i) => (
          <div key={id} style={{ position: 'absolute', top: ly - 29, ...(side === 'right' ? { left: lx } : { right: 1920 - lx }), padding: '7px 20px 9px', background: '#071014d9', color: INK, borderRadius: 4, font: `400 32px ${FONT}`, letterSpacing: '0.01em', whiteSpace: 'nowrap', opacity: move(frame, beat(1 + i) + 8, beat(1 + i) + 22, 0, 1) }}>{name}</div>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- the end

/** The words under the logo. The logo itself is moved by HyperFrames, in logo/. */
const Under: React.FC<{ text: string; from: number; top: number; size: number; color?: string }> = ({ text, from, top, size, color = INK }) => {
  const p = move(useCurrentFrame(), from, from + 30, 0, 1);
  return <div style={{ position: 'absolute', top, width: 1920, textAlign: 'center', font: `350 ${size}px/1.3 ${FONT}`, letterSpacing: `${0.015 + 0.02 * (1 - p)}em`, color, opacity: p, filter: `blur(${5 * (1 - p)}px)` }}>{text}</div>;
};

const Plain: React.FC<{ name: string; text: string; from?: number; to: number; left?: number }> = ({ name, text, from = beat(1), to, left }) => (
  <AbsoluteFill><Clip name={name} /><Caption text={text} from={from} to={to} left={left} /></AbsoluteFill>
);

// ---------------------------------------------------------------- sound

// Few and quiet, under the music. All from Mixkit. from: the picture they belong to.
const SOUNDS: { from: number; src: string; volume: number; length: number }[] = [
  { from: bar(3) + beat(3), src: 'switch-tap', volume: 0.3, length: 40 }, // the light of the logo comes on
  { from: bar(7.5) + 10, src: 'mech-robotic-futuristic', volume: 0.16, length: 130 }, // the arms come down
  { from: bar(7.5) + 188, src: 'lock-quick', volume: 0.25, length: 40 }, // the instruments are in
  ...LIT.slice(0, 5).map((f) => ({ from: bar(10) + f, src: 'mech-tech-movement', volume: 0.12, length: 30 })), // the next joint
  { from: bar(15) + TEAR, src: 'bass-hit-short', volume: 0.6, length: 90 }, // the duct tears
  ...MARKS.map((_, i) => ({ from: bar(20) + beat(1 + i), src: 'switch-tap', volume: 0.2, length: 40 })), // each landmark
];

export const Promo: React.FC<{ music: boolean }> = ({ music }) => (
  <AbsoluteFill style={{ background: '#06090c' }}>
    <Shot name="Machine" from={0} to={bar(1.5)}><Plain name="machine" text="A surgical robot." from={beat(1.5)} to={bar(1.5)} /></Shot>
    <Shot name="Monitor" from={bar(1.5)} to={bar(3)}><Plain name="monitor" text="A patient who does not exist." to={bar(1.5)} left={1060} /></Shot>
    <Shot name="Logo opens" from={bar(3)} to={bar(5)}><Clip name="intro" /><Under text="Surgical robot training simulator" from={beat(5.5)} top={690} size={46} color="#b9c9d0" /></Shot>
    <Shot name="Room" from={bar(5)} to={bar(7.5)}><Plain name="room" text="Walk into the operating room." to={bar(2.5)} /></Shot>
    <Shot name="Access" from={bar(7.5)} to={bar(10)}><Plain name="access" text="Dock the robot over the patient." to={bar(2.5)} /></Shot>
    <Shot name="Robot" from={bar(10)} to={bar(13)}><Robot /></Shot>
    <Shot name="Joint" from={bar(13)} to={bar(15)}><Plain name="joint" text="Its joints follow published research data." to={bar(2)} /></Shot>
    <Shot name="Exposure" from={bar(15)} to={bar(20)}><Exposure /></Shot>
    <Shot name="Landmarks" from={bar(20)} to={bar(22.5)}><Landmarks /></Shot>
    <Shot name="Medicine" from={bar(22.5)} to={bar(23.75)}><Plain name="medicine" text="For medical students." from={10} to={bar(1.25)} /></Shot>
    <Shot name="Engineering" from={bar(23.75)} to={bar(25)}><Plain name="engineering" text="And for engineers." from={10} to={bar(1.25)} /></Shot>
    <Shot name="Wide" from={bar(25)} to={bar(27)}><Clip name="wide" style={{ scale: '1.08', transformOrigin: '100% 50%' }} /><Caption text="It runs in a web browser." from={beat(1)} to={bar(2)} /></Shot>
    <Shot name="Logo closes" from={bar(27)} to={LENGTH} last><Clip name="outro" />
      <Under text="Free and open source, for learning." from={beat(2)} top={590} size={54} />
      <Under text="Early version. Not reviewed by a surgeon. For practice only." from={beat(4)} top={776} size={36} color="#b4c5cc" />
      <Under text="Music: “Convergence” by Scott Buckley, released under CC BY 4.0, shortened and edited. www.scottbuckley.com.au" from={beat(6)} top={906} size={24} color="#8fa3ad" />
      <Under text="Organs, changed by us: BodyParts3D, © The Database Center for Life Science, CC BY 4.0; HuBMAP, CC BY 4.0. Robot: dVRK project." from={beat(6)} top={946} size={24} color="#8fa3ad" />
    </Shot>
    <End />
    {music && <Audio src={staticFile('audio/convergence.wav')} volume={0.85} />}
    {SOUNDS.map((s, i) => (
      <Sequence key={i} name={s.src} from={s.from} durationInFrames={s.length} layout="none">
        <Audio src={staticFile(`audio/${s.src}.mp3`)} volume={(f) => s.volume * interpolate(f, [s.length - 12, s.length], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

const End: React.FC = () => <AbsoluteFill style={{ background: '#000', opacity: move(useCurrentFrame(), LENGTH - 36, LENGTH - 4, 0, 1, Easing.linear) }} />;

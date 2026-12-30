// The promo video, third version. Every cut sits on the beat of the sound: one beat is 0.80515 seconds, and beat 0, the first big hit, is at 10.442 seconds.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';

const beat = (k: number) => Math.round((10.4419 + 0.80515 * k) * 30);
export const LENGTH = 1125;
const [INK, SOFT, LAMP] = ['#f1f6f8', '#a9bac2', '#f2c572'];
const SERIF = '"Instrument Serif", serif';
const SANS = '"Instrument Sans Variable", sans-serif';
const BAR = 132; // the black bars above and below
const OUT = Easing.bezier(0.16, 1, 0.3, 1);

/** From a to b between two pictures, and still before and after. */
const move = (frame: number, from: number, to: number, a: number, b: number, easing: (t: number) => number = OUT) =>
  interpolate(frame, [from, Math.max(from + 1, to)], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });

/** Moves a picture to the right of the words. */
const ASIDE = 'translate(270px, -70px) scale(1.3)';

/** One shot, from beat to beat. It lands with a push that settles, then keeps creeping in. */
const Shot: React.FC<{ from: number; to: number; push?: number; at?: string; children: React.ReactNode }> = ({ from, to, push = 0.09, at = '50% 50%', children }) => (
  <Sequence from={from < -12.9 ? 0 : beat(from)} durationInFrames={(to > 40 ? LENGTH : beat(to)) - (from < -12.9 ? 0 : beat(from))}><Push push={push} at={at}>{children}</Push></Sequence>
);
const Push: React.FC<{ push: number; at: string; children: React.ReactNode }> = ({ push, at, children }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ scale: String(1.02 + push * move(frame, 0, 10, 1, 0) + 0.0006 * frame), transformOrigin: at }}>{children}</AbsoluteFill>;
};

const Clip: React.FC<{ name: string; from?: number; speed?: number; look?: string; place?: string }> = ({ name, from = 0, speed = 1, place, look = 'contrast(1.1) saturate(1.05)' }) => (
  <OffthreadVideo muted src={staticFile(`${name}.mp4`)} trimBefore={from} playbackRate={speed} style={{ width: 1920, height: 1080, filter: look, transform: place }} />
);

/** Out of the dark and back into it, for the opening. */
const Dark: React.FC<{ length: number; children: React.ReactNode }> = ({ length, children }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: move(frame, 0, 45, 0, 1, Easing.linear) * move(frame, length - 12, length, 1, 0, Easing.linear) }}>{children}</AbsoluteFill>;
};

/** A quiet line in the opening. */
const Line: React.FC<{ from: number; to: number; children: string }> = ({ from, to, children }) => {
  const frame = useCurrentFrame() - beat(from);
  const length = beat(to) - beat(from);
  if (frame < 0 || frame >= length) return null;
  const p = move(frame, 0, 26, 0, 1);
  return <div style={{ position: 'absolute', left: 0, right: 0, bottom: BAR + 96, textAlign: 'center', font: `400 84px/1 ${SERIF}`, color: INK, letterSpacing: `${0.03 * (1 - p)}em`, opacity: p * move(frame, length - 8, length, 1, 0, Easing.linear), filter: `blur(${8 * (1 - p)}px)`, textShadow: '0 2px 40px #000' }}>{children}</div>;
};

/** Large words, low on the left, over a shade that keeps them readable. */
const Title: React.FC<{ from: number; to: number; small?: string; size?: number; children: string }> = ({ from, to, small, size = 190, children }) => {
  const frame = useCurrentFrame() - beat(from);
  if (frame < 0 || frame >= beat(to) - beat(from)) return null;
  const p = move(frame, 0, 9, 0, 1);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: 'linear-gradient(12deg, #020406e6 8%, #02040680 34%, #02040600 56%)' }} />
      <div style={{ position: 'absolute', left: 112, bottom: BAR + 58, color: INK }}>
        <div style={{ font: `400 ${size}px/0.95 ${SERIF}`, letterSpacing: '-0.015em', translate: `${(1 - p) * -46}px 0`, opacity: p }}>{children}</div>
        {small && <div style={{ font: `450 40px/1.2 ${SANS}`, color: LAMP, marginTop: 18, opacity: move(frame, 4, 14, 0, 1) }}>{small}</div>}
      </div>
    </AbsoluteFill>
  );
};

/** A robot alone, with its name. */
const Robot: React.FC<{ name: string; title: string }> = ({ name, title }) => (
  <AbsoluteFill>
    <Clip name={name} look="contrast(1.18)" />
    <div style={{ position: 'absolute', right: 130, bottom: BAR + 70, textAlign: 'right', font: `400 92px/1.02 ${SERIF}`, color: INK, whiteSpace: 'pre-line' }}>{title}</div>
  </AbsoluteFill>
);

/** A screen of the website, held at a slight angle. */
const Screen: React.FC<{ src: string; turn: number; zoom?: number; x?: number; y?: number }> = ({ src, turn, zoom = 1, x = 0, y = 0 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(circle at 60% 40%, #1d2733, #04070a 75%)', perspective: 2200 }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', width: 1920, height: 1080, borderRadius: 10, boxShadow: '0 40px 160px #000', transform: `translate(${x}px, ${y}px) rotateY(${turn * (1 - frame / 160)}deg) rotateX(3deg) scale(${zoom})` }} />
    </AbsoluteFill>
  );
};

/** A short burst of lamp light on a big hit. */
const Burst: React.FC<{ at: number; strength: number }> = ({ at, strength }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 45%, #ffe9c0, #f2c57255 45%, #0000 80%)', mixBlendMode: 'screen', opacity: frame < beat(at) ? 0 : move(frame, beat(at), beat(at) + 16, strength, 0) }} />;
};

const Logo: React.FC<{ width: number; top: number }> = ({ width, top }) => {
  const p = move(useCurrentFrame(), 0, 30, 0, 1);
  return <Img src={staticFile('lockup.svg')} style={{ position: 'absolute', left: (1920 - width) / 2, top, width, scale: String(1.12 - 0.12 * p), filter: `drop-shadow(0 0 ${70 * (1 - p) + 14}px #f2c57288)` }} />;
};

const Under: React.FC<{ from: number; top: number; size: number; color?: string; serif?: boolean; children: string }> = ({ from, top, size, color = INK, serif, children }) => (
  <div style={{ position: 'absolute', top, left: 180, right: 180, textAlign: 'center', font: `${serif ? 400 : 450} ${size}px/1.35 ${serif ? SERIF : SANS}`, color, opacity: move(useCurrentFrame(), from, from + 16, 0, 1) }}>{children}</div>
);

export const Promo: React.FC = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    {/* the quiet part */}
    <Shot from={-13} to={-8} push={0}><Dark length={beat(-8)}><Clip name="wire-dark" look="contrast(1.2) brightness(0.8)" /></Dark></Shot>
    <Shot from={-8} to={-4} push={0}><Dark length={beat(-4) - beat(-8)}><Clip name="gears-dark" look="contrast(1.2) brightness(0.95)" /></Dark></Shot>
    <Shot from={-4} to={-1} push={0}><Dark length={beat(-1) - beat(-4)}><Clip name="machine" from={20} look="contrast(1.35) brightness(0.55) saturate(0.7)" /></Dark></Shot>
    <Line from={-11} to={-8}>Some work leaves no room for error.</Line>
    <Line from={-7.5} to={-4}>One slip, and it is over.</Line>
    <Line from={-3.5} to={-1}>So practise where no one gets hurt.</Line>

    {/* the hit */}
    <Shot from={0} to={3} push={0.05}><AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 45%, #1b2632, #020406 70%)' }} /><Logo width={1100} top={360} /><Under from={beat(1) - beat(0)} top={640} size={58}>A robot arm simulator</Under></Shot>
    <Shot from={3} to={3.5}><Robot name="robot-surgery" title={'da Vinci\nResearch Kit'} /></Shot>
    <Shot from={3.5} to={4}><Robot name="robot-wire" title={'Franka\nPanda'} /></Shot>
    <Shot from={4} to={4.5}><Robot name="robot-chips" title={'UR3e'} /></Shot>
    <Shot from={4.5} to={5}><Robot name="robot-gears" title={'ABB\nYuMi'} /></Shot>

    {/* the four fields */}
    <Shot from={5} to={6}><Clip name="access" from={60} speed={2.6} /></Shot>
    <Shot from={6} to={7} at="45% 55%"><Clip name="exposure" from={150} speed={2} /></Shot>
    <Shot from={7} to={8} push={0.16} at="40% 60%"><Clip name="exposure" from={262} speed={2} look="contrast(1.15) saturate(1.15)" /></Shot>
    <Shot from={8} to={9} at="50% 55%"><Clip name="burn" from={8} speed={2} /></Shot>
    <Title from={5} to={7} small="Clear the way to the critical view of safety">Surgery</Title>
    <Title from={7} to={8}>Pull too hard. It tears.</Title>
    <Title from={8} to={9}>So go slowly.</Title>

    <Shot from={9} to={10}><Clip name="wire-hero" place={ASIDE} /></Shot>
    <Shot from={10} to={11}><Clip name="wire-run" from={2} speed={2.3} /></Shot>
    <Title from={9} to={11} small="Follow the bend. Never touch.">Wire tracing</Title>

    <Shot from={11} to={12}><Clip name="chips-hero" place={ASIDE} /></Shot>
    <Shot from={12} to={13}><Clip name="chips-set" from={6} speed={2.1} place={ASIDE} /></Shot>
    <Title from={11} to={13} small="Measured to a hundredth of a millimetre">Chip placement</Title>

    <Shot from={13} to={14}><Clip name="gears-set" speed={2} place={ASIDE} /></Shot>
    <Shot from={14} to={15}><Clip name="gears-run" place={ASIDE} /></Shot>
    <Title from={13} to={15} small="Two hands. Three wheels.">Watch gears</Title>

    {/* what it does */}
    <Shot from={15} to={17} at="45% 40%"><Screen src="ui-parts.jpg" turn={-9} zoom={0.84} x={90} y={0} /></Shot>
    <Title from={15} to={17} size={150}>Learn every part.</Title>
    <Shot from={17} to={18}><Clip name="joint" from={40} speed={1.6} /></Shot>
    <Title from={17} to={18} size={150}>Move every joint.</Title>
    <Shot from={18} to={19}><Screen src="ui-hint.jpg" turn={8} zoom={1.12} x={70} y={30} /></Shot>
    <Title from={18} to={19} size={150}>Stuck? Ask.</Title>
    <Shot from={19} to={21} push={0.12}><Screen src="ui-report.jpg" turn={-7} zoom={1.06} x={520} y={0} /></Shot>
    <Title from={19} to={21} size={150} small="An example. Practice feedback only.">See every mistake.</Title>

    {/* who it is for */}
    <Shot from={21} to={22}><Clip name="medicine" from={30} /></Shot>
    <Title from={21} to={22} size={150}>For medical students.</Title>
    <Shot from={22} to={23}><Clip name="engineering" from={30} /></Shot>
    <Title from={22} to={23} size={150}>For engineers.</Title>
    <Shot from={23} to={23.5}><Clip name="wire-run" from={34} /></Shot>
    <Shot from={23.5} to={24}><Clip name="chips-set" from={26} place={ASIDE} /></Shot>
    <Shot from={24} to={24.5}><Clip name="gears-set" from={26} place={ASIDE} /></Shot>
    <Shot from={24.5} to={25}><Clip name="burn" from={52} /></Shot>
    <Title from={23} to={25} size={150}>For steady hands.</Title>

    {/* the end */}
    <Shot from={25} to={27} push={0.12}><Clip name="wide" from={10} /></Shot>
    <Title from={25} to={26} size={170}>In your browser.</Title>
    <Title from={26} to={27} size={170}>Free.</Title>
    <Shot from={27} to={99} push={0.04}>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 38%, #1b2632, #020406 70%)' }} />
      <Logo width={860} top={262} />
      <Under from={beat(28) - beat(27)} top={478} size={70} serif>Precision is practised.</Under>
      <Under from={beat(28.5) - beat(27)} top={640} size={31} color={SOFT}>Early version. No surgeon and no robot maker has reviewed it. For practice only.</Under>
      <Under from={beat(29) - beat(27)} top={716} size={23} color={SOFT}>Everything shown is simulated. Not connected to the makers of the robots. Organs, changed by us: BodyParts3D, © The Database Center for Life Science, CC BY 4.0; HuBMAP, CC BY 4.0. Robot models: dVRK project, Franka, Universal Robots, Robotiq (ROS-Industrial), Örebro University.</Under>
    </Shot>

    <Burst at={0} strength={0.9} /><Burst at={5} strength={0.35} /><Burst at={15} strength={0.35} /><Burst at={25} strength={0.4} /><Burst at={27} strength={0.6} />
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 50%, #0000 55%, #000000a0 100%)' }} />
    <div style={{ position: 'absolute', inset: '0 0 auto 0', height: BAR, background: '#000' }} />
    <div style={{ position: 'absolute', inset: 'auto 0 0 0', height: BAR, background: '#000' }} />
    <End />
    <Audio src={staticFile('audio/drama.wav')} />
  </AbsoluteFill>
);

const End: React.FC = () => <AbsoluteFill style={{ background: '#000', opacity: move(useCurrentFrame(), LENGTH - 24, LENGTH - 2, 0, 1, Easing.linear) }} />;

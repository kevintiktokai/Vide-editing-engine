import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate, spring } from 'remotion';
import type {
  OverlayCallout,
  OverlayCaptionCard,
  OverlayCaptions,
  OverlayLowerThird,
  OverlayOutro,
  OverlayProgressBar,
  OverlayProps,
} from './types';

/** Transparent overlay: captions + graphics, frame-locked to the base render. */
export const Overlay: React.FC<OverlayProps> = (props) => {
  const { captions, callouts, lowerThirds, progressBar, outro } = props;
  const { durationInFrames, fps } = useVideoConfig();
  const totalSec = durationInFrames / fps;

  return (
    <AbsoluteFill style={{ backgroundColor: 'transparent' }}>
      {progressBar.enabled && <ProgressBarView bar={progressBar} totalSec={totalSec} />}
      {captions && <CaptionsView captions={captions} />}
      {callouts.map((c, i) => (
        <CalloutView key={`c${i}`} callout={c} />
      ))}
      {lowerThirds.map((l, i) => (
        <LowerThirdView key={`l${i}`} third={l} />
      ))}
      {outro.enabled && <OutroView outro={outro} totalSec={totalSec} />}
    </AbsoluteFill>
  );
};

const now = (frame: number, fps: number): number => frame / fps;

function positionStyle(position: string): React.CSSProperties {
  switch (position) {
    case 'lower-third':
      return { justifyContent: 'flex-end', paddingBottom: '22%' };
    case 'center':
      return { justifyContent: 'center' }; // explicit opt-in only — covers the face on talking heads
    case 'upper':
    case 'auto':
    default:
      // House rule: captions sit above the speaker's head, never over the face.
      return { justifyContent: 'flex-start', paddingTop: '7%' };
  }
}

const CaptionsView: React.FC<{ captions: OverlayCaptions }> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = now(frame, fps);
  const card = captions.cards.find((c) => t >= c.start && t <= c.end);
  if (!card) return null;
  return <CaptionCardView card={card} captions={captions} t={t} />;
};

const CaptionCardView: React.FC<{ card: OverlayCaptionCard; captions: OverlayCaptions; t: number }> = ({
  card,
  captions,
  t,
}) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const hormozi = captions.style === 'hormozi';
  const fontSize = Math.round(captions.fontSizePx * (hormozi ? 1.25 : 1));
  const enterFrames = Math.round((t - card.start) * fps);
  const pop = spring({ frame: Math.max(0, enterFrames), fps, config: { damping: 14, stiffness: 160 }, durationInFrames: 8 });

  return (
    <AbsoluteFill
      style={{
        ...positionStyle(captions.position),
        alignItems: 'center',
        flexDirection: 'row',
        flexWrap: 'wrap',
        padding: '0 8%',
        gap: '0.2em',
        transform: `scale(${interpolate(pop, [0, 1], [0.9, 1])})`,
      }}
    >
      {card.words.map((w, i) => {
        const active = t >= w.start && t <= w.end;
        const wordPop = active
          ? spring({ frame: Math.max(0, Math.round((t - w.start) * fps)), fps, config: { damping: 12, stiffness: 200 }, durationInFrames: 6 })
          : 1;
        const scale = active ? interpolate(typeof wordPop === 'number' ? wordPop : 1, [0, 1], [1, captions.activeWordHighlight.scale]) : 1;
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              fontFamily: `${captions.font}, Inter, Montserrat, Arial, sans-serif`,
              fontWeight: 800,
              fontSize,
              lineHeight: 1.1,
              color: active ? captions.activeWordHighlight.color : captions.color,
              WebkitTextStroke: `${captions.stroke.widthPx}px ${captions.stroke.color}`,
              paintOrder: 'stroke fill',
              textShadow: `0 4px ${captions.shadow.blur}px ${withAlpha(captions.shadow.color, captions.shadow.opacity)}`,
              textTransform: captions.uppercase || hormozi ? 'uppercase' : 'none',
              transform: `scale(${scale})`,
              margin: '0 0.12em',
            }}
          >
            {w.text}
          </span>
        );
      })}
    </AbsoluteFill>
  );
};

const CalloutView: React.FC<{ callout: OverlayCallout }> = ({ callout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = now(frame, fps);
  if (t < callout.start || t > callout.end) return null;
  const pop = spring({ frame: Math.round((t - callout.start) * fps), fps, config: { damping: 13 }, durationInFrames: 8 });
  return (
    <AbsoluteFill style={{ ...positionStyle(callout.position), alignItems: 'center' }}>
      <div
        style={{
          transform: `scale(${interpolate(pop, [0, 1], [0.7, 1])})`,
          background: callout.style === 'banner' ? 'rgba(0,0,0,0.7)' : '#FFE600',
          color: callout.style === 'banner' ? '#fff' : '#111',
          fontFamily: 'Inter, Montserrat, Arial, sans-serif',
          fontWeight: 800,
          fontSize: '3.2vw',
          padding: '0.4em 0.8em',
          borderRadius: callout.style === 'badge' ? '0.4em' : 0,
        }}
      >
        {callout.text}
      </div>
    </AbsoluteFill>
  );
};

const LowerThirdView: React.FC<{ third: OverlayLowerThird }> = ({ third }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = now(frame, fps);
  if (t < third.start || t > third.end) return null;
  const slide = spring({ frame: Math.round((t - third.start) * fps), fps, config: { damping: 16 }, durationInFrames: 10 });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: '18%' }}>
      <div
        style={{
          transform: `translateX(${interpolate(slide, [0, 1], [-40, 0])}px)`,
          opacity: slide,
          background: 'rgba(0,0,0,0.55)',
          padding: '0.5em 1em',
          textAlign: 'center',
          fontFamily: 'Inter, Montserrat, Arial, sans-serif',
        }}
      >
        <div style={{ color: '#fff', fontWeight: 800, fontSize: '3vw' }}>{third.title}</div>
        {third.subtitle && <div style={{ color: '#eee', fontWeight: 500, fontSize: '2.1vw' }}>{third.subtitle}</div>}
      </div>
    </AbsoluteFill>
  );
};

const ProgressBarView: React.FC<{ bar: OverlayProgressBar; totalSec: number }> = ({ bar, totalSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pct = interpolate(now(frame, fps), [0, totalSec], [0, 100], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: bar.position === 'bottom' ? 'flex-end' : 'flex-start' }}>
      <div style={{ width: `${pct}%`, height: bar.heightPx, background: bar.color }} />
    </AbsoluteFill>
  );
};

const OutroView: React.FC<{ outro: OverlayOutro; totalSec: number }> = ({ outro, totalSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = now(frame, fps);
  const start = Math.max(0, totalSec - outro.durationSec);
  if (t < start) return null;
  const appear = spring({ frame: Math.round((t - start) * fps), fps, config: { damping: 14 }, durationInFrames: 12 });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', background: `rgba(0,0,0,${interpolate(appear, [0, 1], [0, 0.6])})` }}>
      <div
        style={{
          transform: `scale(${interpolate(appear, [0, 1], [0.6, 1])})`,
          color: '#fff',
          fontFamily: 'Inter, Montserrat, Arial, sans-serif',
          fontWeight: 800,
          fontSize: '6vw',
          textAlign: 'center',
        }}
      >
        {outro.cta}
      </div>
    </AbsoluteFill>
  );
};

function withAlpha(hex: string, opacity: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, opacity))})`;
}

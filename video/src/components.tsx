import React, {type ReactNode} from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {colors} from './theme';

export const fade = (frame: number, duration: number, edge = 12) =>
  interpolate(frame, [0, edge, duration - edge, duration], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

export const SceneShell: React.FC<{
  duration: number;
  children: ReactNode;
  light?: boolean;
  accent?: boolean;
}> = ({duration, children, light = false, accent = false}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        opacity: fade(frame, duration),
        overflow: 'hidden',
        color: light ? colors.ink : colors.warm,
        background: light
          ? `radial-gradient(circle at 76% 4%, rgba(82,102,232,.12), transparent 33%), ${colors.warm}`
          : accent
            ? `radial-gradient(circle at 50% 48%, rgba(185,232,63,.18), transparent 30%), ${colors.ink}`
            : `radial-gradient(circle at 78% 12%, rgba(185,232,63,.10), transparent 32%), ${colors.ink}`,
      }}
    >
      <Grid light={light} />
      {children}
    </AbsoluteFill>
  );
};

export const Grid: React.FC<{light?: boolean}> = ({light = false}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        opacity: light ? 0.25 : 0.17,
        transform: `translateY(${(frame * 0.18) % 48}px)`,
        backgroundImage: `linear-gradient(${light ? 'rgba(17,26,22,.14)' : 'rgba(247,248,243,.14)'} 1px, transparent 1px), linear-gradient(90deg, ${light ? 'rgba(17,26,22,.14)' : 'rgba(247,248,243,.14)'} 1px, transparent 1px)`,
        backgroundSize: '48px 48px',
        maskImage: 'linear-gradient(to bottom, rgba(0,0,0,.7), transparent 92%)',
      }}
    />
  );
};

export const Grain: React.FC = () => (
  <AbsoluteFill
    style={{
      pointerEvents: 'none',
      opacity: 0.045,
      mixBlendMode: 'screen',
      backgroundImage:
        "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.88' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.72'/%3E%3C/svg%3E\")",
    }}
  />
);

export const BrandMark: React.FC<{size?: number; glow?: boolean}> = ({
  size = 124,
  glow = true,
}) => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 14) * 0.018;
  return (
    <Img
      src={staticFile('logo-mark.svg')}
      style={{
        width: size,
        height: size,
        transform: `scale(${pulse})`,
        filter: glow ? 'drop-shadow(0 20px 52px rgba(185,232,63,.25))' : undefined,
      }}
    />
  );
};

export const Kicker: React.FC<{children: ReactNode; dark?: boolean}> = ({
  children,
  dark = false,
}) => (
  <div
    style={{
      color: dark ? colors.green : colors.lime,
      fontSize: 22,
      fontWeight: 800,
      letterSpacing: '0.2em',
      textTransform: 'uppercase',
    }}
  >
    {children}
  </div>
);

export const BigTitle: React.FC<{
  children: ReactNode;
  size?: number;
  delay?: number;
  align?: 'left' | 'center';
}> = ({children, size = 122, delay = 0, align = 'left'}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const enter = spring({frame: frame - delay, fps, config: {damping: 16, stiffness: 105}});
  return (
    <div
      style={{
        fontSize: size,
        fontWeight: 850,
        lineHeight: 0.98,
        letterSpacing: '-0.07em',
        textAlign: align,
        transform: `translateY(${interpolate(enter, [0, 1], [70, 0])}px) scale(${interpolate(enter, [0, 1], [0.96, 1])})`,
        opacity: enter,
      }}
    >
      {children}
    </div>
  );
};

export const Pill: React.FC<{
  children: ReactNode;
  lime?: boolean;
  dark?: boolean;
  delay?: number;
}> = ({children, lime = false, dark = false, delay = 0}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const enter = spring({frame: frame - delay, fps, config: {damping: 15, stiffness: 120}});
  return (
    <div
      style={{
        padding: '13px 22px',
        borderRadius: 999,
        border: `1px solid ${dark ? 'rgba(17,26,22,.15)' : 'rgba(247,248,243,.16)'}`,
        color: lime ? colors.ink : dark ? colors.ink : colors.warm,
        background: lime
          ? colors.lime
          : dark
            ? 'rgba(255,255,255,.76)'
            : 'rgba(247,248,243,.06)',
        boxShadow: lime ? '0 12px 40px rgba(185,232,63,.18)' : 'none',
        fontSize: 24,
        fontWeight: 740,
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [24, 0])}px)`,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </div>
  );
};

export const Caption: React.FC<{children: ReactNode}> = ({children}) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 34,
      display: 'flex',
      justifyContent: 'center',
      pointerEvents: 'none',
    }}
  >
    <div
      style={{
        maxWidth: 1360,
        minHeight: 58,
        padding: '11px 26px 13px',
        borderRadius: 15,
        color: colors.warm,
        background: 'rgba(17,26,22,.84)',
        boxShadow: '0 12px 40px rgba(0,0,0,.18)',
        fontSize: 31,
        fontWeight: 680,
        lineHeight: 1.25,
        textAlign: 'center',
      }}
    >
      {children}
    </div>
  </div>
);

export const DeviceFrame: React.FC<{
  src: string;
  type: 'desktop' | 'phone';
  style?: React.CSSProperties;
}> = ({src, type, style}) => (
  <div
    style={{
      position: 'relative',
      overflow: 'hidden',
      border: type === 'phone' ? '12px solid #0C110E' : '7px solid #18201C',
      borderRadius: type === 'phone' ? 48 : 22,
      background: '#fff',
      boxShadow: '0 40px 100px rgba(10,18,13,.24)',
      ...style,
    }}
  >
    {type === 'phone' && (
      <div
        style={{
          position: 'absolute',
          zIndex: 2,
          top: 10,
          left: '50%',
          width: 92,
          height: 25,
          borderRadius: 30,
          background: '#090D0B',
          transform: 'translateX(-50%)',
        }}
      />
    )}
    <Img src={staticFile(src)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
  </div>
);

export const Arrow: React.FC<{
  x: number;
  y: number;
  width: number;
  progress: number;
  color?: string;
}> = ({x, y, width, progress, color = colors.lime}) => (
  <svg
    width={width}
    height="44"
    viewBox={`0 0 ${width} 44`}
    style={{position: 'absolute', left: x, top: y, overflow: 'visible'}}
  >
    <path
      d={`M 4 22 H ${width - 30}`}
      fill="none"
      stroke={color}
      strokeWidth="5"
      strokeLinecap="round"
      pathLength="1"
      strokeDasharray="1"
      strokeDashoffset={1 - progress}
    />
    <path
      d={`M ${width - 42} 7 L ${width - 24} 22 L ${width - 42} 37`}
      fill="none"
      stroke={color}
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={progress > 0.86 ? 1 : 0}
    />
  </svg>
);

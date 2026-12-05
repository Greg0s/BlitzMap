/** The Ricochet mark: a lightning bolt drawn by three hops between four cities. */
export function LogoMark({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-6 -6 112 112" aria-hidden="true">
      {['M70 9 Q 44 22 30 52', 'M30 52 Q 47 40 64 48', 'M64 48 Q 52 76 30 91'].map((d) => (
        <path key={d} d={d} fill="none" stroke="#6E45E0" strokeWidth={10} strokeLinecap="round" />
      ))}
      <circle cx={70} cy={9} r={7} fill="#9FE3CC" stroke="#211F36" strokeWidth={4} />
      <circle cx={30} cy={52} r={7} fill="#8ED3F0" stroke="#211F36" strokeWidth={4} />
      <circle cx={64} cy={48} r={7} fill="#FFD23F" stroke="#211F36" strokeWidth={4} />
      <circle cx={30} cy={91} r={8.5} fill="#FF4F8B" stroke="#211F36" strokeWidth={4} />
    </svg>
  );
}

export function Wordmark({ size = 40 }: { size?: number }) {
  return (
    <span className="font-display font-bold leading-none tracking-tight text-ink" style={{ fontSize: size }}>
      Blitz<span className="text-jump">Map</span>
    </span>
  );
}

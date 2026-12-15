interface Props {
  label: string;
  value: number; // 0 - 100
  size?: number;
}

export default function HealthRing({ label, value, size = 88 }: Props) {
  const radius = size / 2 - 6;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - value / 100);

  let stroke = '#10B981'; // emerald
  if (value < 60) stroke = '#EF4444'; // rose
  else if (value < 80) stroke = '#F59E0B'; // amber

  return (
    <div className="card p-4 flex flex-col items-center gap-2 card-hover">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#1E2A3A"
            strokeWidth={6}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={stroke}
            strokeWidth={6}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 1.2s ease-out, stroke 0.4s' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="mono text-2xl font-semibold text-text-primary">
            {Math.round(value)}
          </span>
          <span className="text-[10px] text-text-muted font-mono">/ 100</span>
        </div>
      </div>
      <span className="text-xs text-text-secondary font-medium text-center">{label}</span>
    </div>
  );
}

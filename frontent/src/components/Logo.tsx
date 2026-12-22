export default function Logo({ size = 28 }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 60 60"
      fill="#D97757"
    >
      {Array.from({ length: 14 }, (_, i) => (
        <rect
          key={i}
          x="27.5"
          y="1"
          width="5"
          height="22"
          rx="2.5"
          transform={`rotate(${(i * 360) / 14} 30 30)`}
        />
      ))}
    </svg>
  );
}

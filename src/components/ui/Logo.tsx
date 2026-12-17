interface LogoProps {
  compact?: boolean;
}

export function Logo({ compact = false }: LogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="7" fill="#1D4ED8" />
        <path
          d="M8.5 14.5C8.5 11.4624 10.9624 9 14 9C15.9665 9 17.6919 10.032 18.662 11.5844"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M19.5 13.5C19.5 16.5376 17.0376 19 14 19C12.0335 19 10.3081 17.968 9.33804 16.4156"
          stroke="#BFDBFE"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="14" cy="14" r="1.75" fill="#FFFFFF" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900">
          CommunityConnect
        </span>
      )}
    </span>
  );
}

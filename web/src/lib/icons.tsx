import React from 'react';

export type IconName =
  | 'home' | 'compass' | 'chefHat' | 'bookmark' | 'user' | 'pin' | 'calendar'
  | 'utensils' | 'leaf' | 'store' | 'users' | 'scan' | 'sparkles' | 'flame'
  | 'search' | 'bell' | 'sliders' | 'sun' | 'moon' | 'arrowRight' | 'arrowLeft'
  | 'plus' | 'mic' | 'send' | 'clock' | 'heart' | 'check' | 'globe' | 'book'
  | 'shield' | 'map' | 'x' | 'star' | 'chevronRight';

const A = 'var(--tov-brand-primary)';
const S = 'var(--tov-brand-soft)';

export function VnIcon({ name, className = 'w-5 h-5' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, React.ReactNode> = {
    home: (
      <>
        <path d="M4 13h16a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7Z" fill={S} stroke="currentColor" />
        <path d="M13 4l6 4M15.5 3.5l4.5 5.5" stroke={A} />
        <path d="M7.5 9.5c0-1.5 1-2.5 1-3.5M11 9.5c0-1.5 1-2.5 1-3.5" stroke="currentColor" strokeOpacity="0.65" />
      </>
    ),
    compass: (
      <>
        <path d="M12 4.5 3.5 17.5a11 11 0 0 0 17 0L12 4.5Z" fill={S} stroke="currentColor" />
        <path d="M6.8 14c3.4 1.1 7 1.1 10.4 0" stroke={A} />
        <circle cx="12" cy="12" r="1.4" fill={A} stroke="none" />
      </>
    ),
    chefHat: (
      <>
        <path d="M12 3.5c3.5 0 5.5 4.2 5.5 8.5s-2 8.5-5.5 8.5-5.5-4.2-5.5-8.5S8.5 3.5 12 3.5Z" fill={S} stroke="currentColor" />
        <circle cx="10.2" cy="11.2" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="13.8" cy="11.2" r="0.9" fill="currentColor" stroke="none" />
        <path d="M10.4 14c1 .9 2.2.9 3.2 0" stroke={A} />
        <path d="M19 4.5v3M17.5 6h3" stroke={A} />
      </>
    ),
    bookmark: (
      <>
        <path d="M6 4.5h12a1 1 0 0 1 1 1V20l-7-4.5L5 20V5.5a1 1 0 0 1 1-1Z" fill={S} stroke="currentColor" />
        <path d="M12 12.2c-1.8-1.2-2.6-2.2-2.6-3.2a1.6 1.6 0 0 1 2.6-1.2A1.6 1.6 0 0 1 14.6 9c0 1-.8 2-2.6 3.2Z" fill={A} stroke="none" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="12" r="8.5" fill={S} stroke="currentColor" />
        <circle cx="12" cy="9.4" r="2.7" stroke={A} />
        <path d="M7.6 17.4c1.1-2.2 2.7-3.1 4.4-3.1s3.3.9 4.4 3.1" stroke="currentColor" />
      </>
    ),
    pin: (
      <>
        <path d="M12 21s6.5-5.4 6.5-10.8a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21Z" fill={S} stroke="currentColor" />
        <path d="M9.5 10.8 12 8.5l2.5 2.3" stroke={A} />
        <circle cx="12" cy="11.4" r="1.2" fill={A} stroke="none" />
      </>
    ),
    calendar: (
      <>
        <circle cx="12" cy="12" r="8.5" fill={S} stroke="currentColor" />
        <circle cx="12" cy="8.5" r="2.1" stroke={A} />
        <circle cx="8.8" cy="14.2" r="2" stroke="currentColor" />
        <circle cx="15.2" cy="14.2" r="2" stroke="currentColor" />
      </>
    ),
    utensils: (
      <>
        <path d="M5.5 12h13v2a6.5 6.5 0 0 1-13 0v-2Z" fill={S} stroke="currentColor" />
        <path d="M4 12h16M9.5 7.5c0-1.2.8-2 .8-3M13.5 7.5c0-1.2.8-2 .8-3" stroke={A} />
      </>
    ),
    leaf: (
      <>
        <path d="M12 3.5 5.5 6.2v5.3c0 4.3 2.8 7.5 6.5 9 3.7-1.5 6.5-4.7 6.5-9V6.2L12 3.5Z" fill={S} stroke="currentColor" />
        <path d="M9.5 13.8c1-2.8 3-4.2 5.2-4.6-.4 2.6-1.8 4.6-5.2 4.6Z" fill={A} stroke="none" />
      </>
    ),
    store: (
      <>
        <path d="M4 9.5 5.8 5h12.4L20 9.5" fill={S} stroke={A} />
        <path d="M5.5 9.5V19h13V9.5M9.5 19v-5h5v5" stroke="currentColor" />
      </>
    ),
    users: (
      <>
        <path d="M5 13h14a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6Z" fill={S} stroke="currentColor" />
        <circle cx="9.5" cy="9" r="1.5" stroke={A} />
        <circle cx="14.5" cy="9" r="1.5" stroke={A} />
        <path d="M4 13h16" stroke={A} />
      </>
    ),
    scan: (
      <>
        <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" stroke="currentColor" />
        <path d="M8 12h8" stroke={A} />
        <path d="M9.5 8.8h5M9.5 15.2h5" stroke="currentColor" strokeOpacity="0.65" />
      </>
    ),
    sparkles: (
      <>
        <path d="M12 4.5c2 2.4 2.8 5.2 0 8.5-2.8-3.3-2-6.1 0-8.5Z" fill={S} stroke={A} />
        <path d="M12 13c-3.2-.6-5.6-2.4-6.8-5.2 3.1-.1 5.4 1.4 6.8 5.2Z" stroke="currentColor" />
        <path d="M12 13c3.2-.6 5.6-2.4 6.8-5.2-3.1-.1-5.4 1.4-6.8 5.2Z" stroke="currentColor" />
        <path d="M7.5 16.5c2.8 1 6.2 1 9 0" stroke={A} />
      </>
    ),
    flame: (
      <>
        <path d="M12 3.5c3.2 3 5 5.8 5 9a5 5 0 1 1-10 0c0-1.9.9-3.6 2-5 .3 1.4 1.1 2.2 2 2.4-.4-2.2.2-4.4 1-6.4Z" fill={S} stroke="currentColor" />
        <path d="M12 11.5c1.2 1.2 1.8 2.2 1.8 3.3a1.8 1.8 0 0 1-3.6 0c0-1.1.6-2.1 1.8-3.3Z" fill={A} stroke="none" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" fill={S} stroke="currentColor" />
        <path d="m19.5 19.5-3.8-3.8" stroke={A} />
      </>
    ),
    bell: (
      <>
        <path d="M18 9a6 6 0 1 0-12 0c0 5-2 6.5-2 6.5h16s-2-1.5-2-6.5Z" fill={S} stroke="currentColor" />
        <path d="M10.2 19a2 2 0 0 0 3.6 0" stroke={A} />
      </>
    ),
    sliders: (
      <>
        <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeOpacity="0.45" />
        <circle cx="9" cy="7" r="2" fill={S} stroke={A} />
        <circle cx="15" cy="12" r="2" fill={S} stroke={A} />
        <circle cx="10" cy="17" r="2" fill={S} stroke={A} />
      </>
    ),
    sun: (
      <>
        <circle cx="12" cy="12" r="4.2" fill={S} stroke={A} />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" stroke="currentColor" />
      </>
    ),
    moon: (
      <>
        <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" fill={S} stroke="currentColor" />
        <path d="M16.5 6.5v2M15.5 7.5h2" stroke={A} />
      </>
    ),
    arrowRight: <path d="m9 6 6 6-6 6" stroke="currentColor" />,
    arrowLeft: <path d="m15 6-6 6 6 6" stroke="currentColor" />,
    plus: <path d="M12 5v14M5 12h14" stroke="currentColor" />,
    mic: (
      <>
        <rect x="9" y="4" width="6" height="10" rx="3" fill={S} stroke="currentColor" />
        <path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5" stroke={A} />
      </>
    ),
    send: <path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="8.5" fill={S} stroke="currentColor" />
        <path d="M12 7.5V12l3 2" stroke={A} />
      </>
    ),
    heart: <path d="M12 19.5s-7-4.5-7-9.7a4.2 4.2 0 0 1 7-3.1 4.2 4.2 0 0 1 7 3.1c0 5.2-7 9.7-7 9.7Z" fill={S} stroke="currentColor" />,
    check: <path d="m5 12.5 4.5 4.5L19 7.5" stroke={A} />,
    globe: (
      <>
        <circle cx="12" cy="12" r="8.5" fill={S} stroke="currentColor" />
        <path d="M3.5 12h17M12 3.5c2.6 2.8 2.6 14.2 0 17M12 3.5c-2.6 2.8-2.6 14.2 0 17" stroke={A} />
      </>
    ),
    book: (
      <>
        <path d="M4.5 5.5h5.5a2.5 2.5 0 0 1 2 1v12.5a2 2 0 0 0-2-1H4.5V5.5Z" fill={S} stroke="currentColor" />
        <path d="M19.5 5.5H14a2.5 2.5 0 0 0-2 1v12.5a2 2 0 0 1 2-1h5.5V5.5Z" stroke="currentColor" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3.5 5.5 6.2v5.3c0 4.3 2.8 7.5 6.5 9 3.7-1.5 6.5-4.7 6.5-9V6.2L12 3.5Z" fill={S} stroke="currentColor" />
        <path d="m9 12 2 2 4-4" stroke={A} />
      </>
    ),
    map: (
      <>
        <path d="M3.5 6.5 9 4.5l6 2 5.5-2v13L15 19.5l-6-2-5.5 2v-13Z" fill={S} stroke="currentColor" />
        <path d="M9 4.5v13M15 6.5v13" stroke={A} />
      </>
    ),
    x: <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" />,
    star: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.9L12 3.5Z" fill={S} stroke={A} />,
    chevronRight: <path d="m9 6 6 6-6 6" stroke="currentColor" />,
  };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.sparkles}
    </svg>
  );
}

export function MascotAvatar({
  who,
  size = 'w-12 h-12',
  className = '',
}: {
  who: 'mam' | 'miu' | 'la' | 'bep';
  size?: string;
  className?: string;
}) {
  const altMap = {
    mam: 'Mascot Măm — Trợ lý ẩm thực Việt AI',
    miu: 'Mascot Măm — Thưởng thức Phở & Khám phá quán ngon',
    la: 'Mascot Măm Lá Guard — Hỗ trợ lọc dị ứng theo khai báo',
    bep: 'Mascot Măm Bếp — Hỗ trợ bếp núc & Tủ lạnh AI',
  };
  return (
    <span
      className={`inline-flex items-center justify-center ${size} rounded-full overflow-hidden bg-[#FFF8EE] dark:bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] shrink-0 select-none ${className}`}
    >
      <img
        src={`/assets/mascot_${who}.jpg?v=3`}
        alt={altMap[who]}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover"
      />
    </span>
  );
}

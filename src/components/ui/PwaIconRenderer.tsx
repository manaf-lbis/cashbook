import { ImageResponse } from 'next/og';

export function renderPwaIcon(size: number) {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
          borderRadius: Math.round(size * 0.25),
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M24 19V45"
            stroke="#D1FAE5"
            strokeOpacity="0.6"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M39 19H24C19.5817 19 16 22.5817 16 27V37C16 41.4183 19.5817 45 24 45H39"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 27.5H46"
            stroke="#FFFFFF"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M32 34H42"
            stroke="#D1FAE5"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <circle cx="45" cy="41.5" r="3.25" fill="#A7F3D0" />
        </svg>
      </div>
    ),
    { width: size, height: size }
  );
}

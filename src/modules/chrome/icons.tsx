/** Inline SVG glyphs for the chrome module. All are 16x16 viewBox,
 * currentColor-driven so CSS controls their color. */

import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function svgProps(size: number, rest: Omit<IconProps, 'size'>) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    'aria-hidden': true as const,
    focusable: false as const,
    ...rest,
  };
}

export function IconPlay({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <path d="M5.4 3.05a.62.62 0 0 1 .95-.53l7.1 4.45a.62.62 0 0 1 0 1.06l-7.1 4.45a.62.62 0 0 1-.95-.53V3.05Z" />
    </svg>
  );
}

export function IconPause({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <rect x="4" y="3" width="2.7" height="10" rx="1.1" />
      <rect x="9.3" y="3" width="2.7" height="10" rx="1.1" />
    </svg>
  );
}

export function IconStepBack({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <rect x="3" y="3.2" width="1.8" height="9.6" rx="0.9" />
      <path d="M13.2 3.75v8.5c0 .5-.56.79-.96.5L6.3 8.5a.62.62 0 0 1 0-1l5.94-4.25c.4-.29.96 0 .96.5Z" />
    </svg>
  );
}

export function IconStepForward({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <rect x="11.2" y="3.2" width="1.8" height="9.6" rx="0.9" />
      <path d="M2.8 3.75v8.5c0 .5.56.79.96.5L9.7 8.5a.62.62 0 0 0 0-1L3.76 3.25c-.4-.29-.96 0-.96.5Z" />
    </svg>
  );
}

export function IconCrown({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <path d="M2.4 12.4 1.45 5.9c-.06-.42.42-.7.74-.43l2.6 2.14c.25.2.62.12.76-.16L7.44 3.6a.62.62 0 0 1 1.12 0l1.89 3.85c.14.28.51.36.76.16l2.6-2.14c.32-.27.8.01.74.43l-.95 6.5H2.4Z" />
    </svg>
  );
}

export function IconLock({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)}>
      <path
        d="M5.2 7V5.3a2.8 2.8 0 0 1 5.6 0V7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect x="3.6" y="7" width="8.8" height="6" rx="1.7" fill="currentColor" />
    </svg>
  );
}

export function IconSidebar({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)}>
      <rect
        x="1.9"
        y="3"
        width="12.2"
        height="10"
        rx="1.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <line x1="9.9" y1="3.6" x2="9.9" y2="12.4" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function IconUpload({ size = 16, ...rest }: IconProps) {
  return (
    <svg
      {...svgProps(size, rest)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 10V2.9M8 2.9 5.3 5.6M8 2.9l2.7 2.7" />
      <path d="M2.9 10.6v1.5c0 .55.45 1 1 1h8.2c.55 0 1-.45 1-1v-1.5" />
    </svg>
  );
}

export function IconClose({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" />
    </svg>
  );
}

export function IconAlert({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <path d="M7.46 2.53a.62.62 0 0 1 1.08 0l5.9 10.2a.62.62 0 0 1-.54.94H2.1a.62.62 0 0 1-.54-.94l5.9-10.2ZM8 6.1c-.35 0-.62.28-.6.63l.12 2.8a.48.48 0 0 0 .96 0l.12-2.8a.6.6 0 0 0-.6-.63Zm0 5.05a.72.72 0 1 0 0 1.44.72.72 0 0 0 0-1.44Z" />
    </svg>
  );
}

export function IconGlobe({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="none" stroke="currentColor" strokeWidth="1.3">
      <circle cx="8" cy="8" r="6" />
      <ellipse cx="8" cy="8" rx="2.6" ry="6" />
      <line x1="2.2" y1="8" x2="13.8" y2="8" />
    </svg>
  );
}

export function IconChart({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <rect x="2.4" y="8.2" width="2.7" height="5.4" rx="0.9" />
      <rect x="6.65" y="5.2" width="2.7" height="8.4" rx="0.9" />
      <rect x="10.9" y="2.4" width="2.7" height="11.2" rx="0.9" />
    </svg>
  );
}

export function IconNetwork({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)}>
      <line x1="4.4" y1="4.4" x2="11.8" y2="6.3" stroke="currentColor" strokeWidth="1.2" />
      <line x1="4.4" y1="4.4" x2="6" y2="11.8" stroke="currentColor" strokeWidth="1.2" />
      <line x1="6" y1="11.8" x2="11.8" y2="6.3" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="4.2" cy="4.2" r="2.1" fill="currentColor" />
      <circle cx="12" cy="6.4" r="2.1" fill="currentColor" />
      <circle cx="6.1" cy="12" r="2.1" fill="currentColor" />
    </svg>
  );
}

export function IconChat({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="currentColor">
      <path d="M2.2 4.6a2.1 2.1 0 0 1 2.1-2.1h7.4a2.1 2.1 0 0 1 2.1 2.1v4.2a2.1 2.1 0 0 1-2.1 2.1H7.3l-2.9 2.7a.5.5 0 0 1-.84-.37V10.9h-.16a2.1 2.1 0 0 1-1.2-1.9V4.6Z" />
    </svg>
  );
}

export function IconEmpty({ size = 16, ...rest }: IconProps) {
  return (
    <svg {...svgProps(size, rest)} fill="none" stroke="currentColor" strokeWidth="1.2">
      <circle cx="8" cy="8" r="5.6" strokeDasharray="2.6 2.7" />
    </svg>
  );
}

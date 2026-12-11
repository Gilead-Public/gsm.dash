// @ts-check
// The overview strip's line icons (#61): 16-unit outlines in the current text colour, one per name a metric group's
// `icon` can take, and `population` for the Population tile.

/** @type {Record<string, import('react').ReactNode>} */
export const ICON_SHAPES = {
  population: (
    <>
      <circle cx="6" cy="5.2" r="2.4" />
      <path d="M1.6 13.6c0-2.6 2-4.4 4.4-4.4s4.4 1.8 4.4 4.4" />
      <circle cx="11.6" cy="5.8" r="1.9" />
      <path d="M11.4 9.3c1.9 0 3.2 1.5 3.2 3.6" />
    </>
  ),
  disposition: (
    <>
      <rect x="3" y="2.6" width="10" height="11.8" rx="1.6" />
      <rect x="5.9" y="1.4" width="4.2" height="2.6" rx="0.9" />
      <path d="M5.6 7.2h4.8M5.6 9.6h4.8M5.6 12h2.8" />
    </>
  ),
  ip: (
    <g transform="rotate(-45 8 8)">
      <rect x="1.6" y="5.4" width="12.8" height="5.2" rx="2.6" />
      <path d="M8 5.4v5.2" />
    </g>
  ),
  events: <path d="M1.2 8.6h3.2l2-5 3 9.4 2-4.4h3.4" />,
  eligibility: (
    <>
      <path d="M8 1.8 14.4 5 8 8.2 1.6 5Z" />
      <path d="M1.6 8.2 8 11.4l6.4-3.2" />
      <path d="M1.6 11.2 8 14.4l6.4-3.2" />
    </>
  ),
  endpoints: (
    <>
      <circle cx="8" cy="8" r="6.2" />
      <circle cx="8" cy="8" r="3.4" />
      <circle cx="8" cy="8" r="0.7" fill="currentColor" />
    </>
  ),
  deviations: (
    <>
      <path d="M4.4 14.4V1.8" />
      <path d="M4.4 10.4c0-3.4 2.8-5.4 8.2-5.4" />
      <path d="m10.4 2.8 2.4 2.2-2.4 2.2" />
    </>
  ),
  safety: (
    <>
      <path d="M8 1.6 13.6 3.8v4c0 3.3-2.3 5.6-5.6 6.6C4.7 13.4 2.4 11.1 2.4 7.8v-4Z" />
      <path d="M8 5.4v5M5.5 7.9h5" />
    </>
  ),
  data: (
    <>
      <ellipse cx="8" cy="3.8" rx="5.6" ry="2.1" />
      <path d="M2.4 3.8v8.4c0 1.2 2.5 2.1 5.6 2.1s5.6-.9 5.6-2.1V3.8" />
      <path d="M2.4 8c0 1.2 2.5 2.1 5.6 2.1s5.6-.9 5.6-2.1" />
    </>
  ),
  group: (
    <>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </>
  ),
};

/** @param {{ name: string }} props */
export function GroupIcon({ name }) {
  return (
    <svg className="ov-ico" data-icon={name} width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_SHAPES[name]}
    </svg>
  );
}

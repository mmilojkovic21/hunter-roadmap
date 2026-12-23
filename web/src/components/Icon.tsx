const PATHS: Record<string, React.ReactNode> = {
  flame: (<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />),
  arrow: (<><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></>),
  back: (<><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></>),
  check: (<polyline points="20 6 9 17 4 12" />),
  // inventar
  crown: (<path d="M4 18h16M4 15l-1-9 5 4 4-6 4 6 5-4-1 9z" />),
  gate: (<><path d="M5 21V9a7 7 0 0 1 14 0v12" /><path d="M12 3v18M3 21h18" /></>),
  gem: (<><path d="M7 4h10l4 6-9 11L3 10z" /><path d="M3 10h18M9 10l3 11 3-11-3-6z" /></>),
  // glavni meni (lib/menu.ts)
  status: (<><path d="M12 3l8 9-8 9-8-9z" /><path d="M12 8v4l2 2" /></>),
  map: (<><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" /><path d="M9 4v14M15 6v14" /></>),
  arena: (<><rect x="4" y="5" width="12" height="15" rx="1" /><path d="M8 3h11a1 1 0 0 1 1 1v14" /><path d="M8 11h4M8 14h6" /></>),
  sim: (<><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M10 2h4" /></>),
  inv: (<><rect x="3" y="8" width="18" height="12" rx="1" /><path d="M3 12h18M10 12v3h4v-3M7 8V5h10v3" /></>),
  shadow: (<><path d="M6 21v-9a6 6 0 0 1 12 0v9l-2-2-2 2-2-2-2 2-2-2z" /><path d="M10 11h.01M14 11h.01" /></>),
  lib: (<path d="M4 4h5v16H4zM10 4h4v16h-4zM15 5l4-1 2 15-4 1z" />),
  set: (<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>),
  more: (<><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>),
  play: (<path d="M7 4l12 8-12 8z" />),
  out: (<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />),
  close: (<path d="M6 6l12 12M18 6 6 18" />),
  upload: (<><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></>),
};

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}

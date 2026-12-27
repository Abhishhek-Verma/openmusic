interface IconProps {
  size?: number;
  class?: string;
}

const base = (size = 22, cls = '') => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
  class: cls,
  'aria-hidden': true,
});

export const IconLibrary = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="m16 6 4 14" />
    <path d="M12 6v14" />
    <path d="M8 8v12" />
    <path d="M4 4v16" />
  </svg>
);

export const IconImport = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

export const IconSearch = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </svg>
);

export const IconSettings = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const IconPlay = ({ size = 22, class: cls = '' }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" class={cls} aria-hidden="true">
    <path d="M6.5 4.8v14.4a1 1 0 0 0 1.52.85l11.2-7.2a1 1 0 0 0 0-1.7L8.02 3.95A1 1 0 0 0 6.5 4.8Z" />
  </svg>
);

export const IconPause = ({ size = 22, class: cls = '' }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" class={cls} aria-hidden="true">
    <rect x="6" y="4" width="4.5" height="16" rx="1.4" />
    <rect x="13.5" y="4" width="4.5" height="16" rx="1.4" />
  </svg>
);

export const IconNext = ({ size = 22, class: cls = '' }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" class={cls} aria-hidden="true">
    <path d="M5 5.6v12.8a1 1 0 0 0 1.56.83l9.4-6.4a1 1 0 0 0 0-1.66l-9.4-6.4A1 1 0 0 0 5 5.6Z" />
    <rect x="17" y="5" width="2.6" height="14" rx="1.2" />
  </svg>
);

export const IconPrev = ({ size = 22, class: cls = '' }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" class={cls} aria-hidden="true">
    <path d="M19 5.6v12.8a1 1 0 0 1-1.56.83l-9.4-6.4a1 1 0 0 1 0-1.66l9.4-6.4A1 1 0 0 1 19 5.6Z" />
    <rect x="4.4" y="5" width="2.6" height="14" rx="1.2" />
  </svg>
);

export const IconShuffle = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="16 3 21 3 21 8" />
    <line x1="4" y1="20" x2="21" y2="3" />
    <polyline points="21 16 21 21 16 21" />
    <line x1="15" y1="15" x2="21" y2="21" />
    <line x1="4" y1="4" x2="9" y2="9" />
  </svg>
);

export const IconRepeat = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="17 1 21 5 17 9" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <polyline points="7 23 3 19 7 15" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
);

export const IconRepeatOne = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="17 1 21 5 17 9" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <polyline points="7 23 3 19 7 15" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    <path d="M11.5 10.5 13 9.5v5" />
  </svg>
);

export const IconQueue = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <circle cx="4" cy="6" r="1" fill="currentColor" />
    <circle cx="4" cy="12" r="1" fill="currentColor" />
    <circle cx="4" cy="18" r="1" fill="currentColor" />
  </svg>
);

export const IconChevronDown = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export const IconChevronLeft = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

export const IconPlus = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

export const IconTrash = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
);

export const IconEdit = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

export const IconX = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

export const IconMusic = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </svg>
);

export const IconLink = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);

export const IconFileText = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="8" y1="13" x2="16" y2="13" />
    <line x1="8" y1="17" x2="13" y2="17" />
  </svg>
);

export const IconUpload = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);

export const IconCheck = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

export const IconAlert = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);

export const IconRetry = ({ size, class: cls }: IconProps) => (
  <svg {...base(size, cls)}>
    <polyline points="23 4 23 10 17 10" />
    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
  </svg>
);

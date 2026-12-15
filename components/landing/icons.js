// Ícones de traço da landing (mesmo desenho do landing-page.html). SVG puro, sem estado, para funcionar em server
// components. Tamanho e cor vêm da className (`size-*`, `text-*`), via currentColor.
function Stroke({ className = "size-5", strokeWidth = 1.8, children }) {
    return (
        <svg
            className={className}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {children}
        </svg>
    );
}

export const ChatIcon = (p) => (
    <Stroke {...p}>
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12Z" />
    </Stroke>
);

export const CalendarIcon = (p) => (
    <Stroke {...p}>
        <rect x="3.5" y="5" width="17" height="15" rx="2" />
        <path d="M8 3v4M16 3v4M3.5 10h17" />
    </Stroke>
);

export const LayersIcon = (p) => (
    <Stroke {...p}>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="m3 13 9 5 9-5" />
    </Stroke>
);

export const UserQuestionIcon = (p) => (
    <Stroke {...p}>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20.5a7.5 7.5 0 0 1 11-6.6M18 15.5v3M18 21.5h.01" />
    </Stroke>
);

export const CheckCircleIcon = (p) => (
    <Stroke {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="m8.5 12 2.5 2.5 4.5-5" />
    </Stroke>
);

export const FlowIcon = (p) => (
    <Stroke {...p}>
        <rect x="3" y="4" width="7" height="6" rx="1.5" />
        <rect x="14" y="14" width="7" height="6" rx="1.5" />
        <path d="M6.5 10v4a3 3 0 0 0 3 3H14" />
    </Stroke>
);

export const LockIcon = (p) => (
    <Stroke {...p}>
        <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
        <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </Stroke>
);

export const PhoneIcon = (p) => (
    <Stroke {...p}>
        <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
        <path d="M11 18.5h2" />
    </Stroke>
);

export const ArrowRightIcon = (p) => (
    <Stroke strokeWidth={2.2} {...p}>
        <path d="M5 12h14M13 6l6 6-6 6" />
    </Stroke>
);

export const CheckIcon = (p) => (
    <Stroke strokeWidth={2.6} {...p}>
        <path d="m5 12.5 4.5 4.5 9.5-10.5" />
    </Stroke>
);

export const SearchIcon = (p) => (
    <Stroke {...p}>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
    </Stroke>
);

export const PencilIcon = (p) => (
    <Stroke {...p}>
        <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5 4 20Z" />
        <path d="m13.5 7 3 3" />
    </Stroke>
);

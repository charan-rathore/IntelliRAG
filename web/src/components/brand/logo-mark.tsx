import { useState } from "react";

/**
 * IntelliRAG's mark: a citation bracket around a passage, with one line
 * highlighted. That is the product in one picture: find the passage, mark the
 * words that support the answer, cite them. An empty bracket would be the
 * refusal.
 *
 * Motion plays once on mount and again on hover: the bracket opens, the
 * passage is read, the highlighter sweeps left to right with a slight
 * hand-drawn tilt (the same tilt as the header's open-panel stroke).
 * Self-contained: its keyframes live in this file, so the mark can be swapped
 * or reverted without touching the stylesheet. Static under reduced motion.
 * The looping version for the README is public/brand/intellirag-mark-animated.svg.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  const [run, setRun] = useState(0);
  return (
    <svg
      key={run}
      viewBox="0 0 64 64"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      onMouseEnter={() => setRun((n) => n + 1)}
    >
      <style>{`
        .irm-b { transform-box: fill-box; animation: irm-open 520ms cubic-bezier(.23,1,.32,1) both; }
        .irm-bl { transform-origin: right center; --irm-dx: 9px; }
        .irm-br { transform-origin: left center; --irm-dx: -9px; }
        .irm-ln { stroke-dasharray: 20; animation: irm-read 420ms cubic-bezier(.23,1,.32,1) 260ms both; }
        .irm-ln2 { animation-delay: 360ms; }
        .irm-hl { transform-box: fill-box; transform-origin: left center; animation: irm-mark 560ms cubic-bezier(.23,1,.32,1) 520ms both; }
        @keyframes irm-open { from { transform: translateX(var(--irm-dx)); opacity: 0; } to { transform: none; opacity: 1; } }
        @keyframes irm-read { from { stroke-dashoffset: 20; } to { stroke-dashoffset: 0; } }
        @keyframes irm-mark {
          0% { transform: scaleX(0) rotate(0deg); }
          70% { transform: scaleX(1.03) rotate(-1.4deg); }
          100% { transform: scaleX(1) rotate(-1.2deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .irm-b, .irm-ln, .irm-hl { animation: none; }
          .irm-hl { transform: rotate(-1.2deg); }
        }
      `}</style>
      {title && <title>{title}</title>}
      <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="#0a0a0b" stroke="#2a2a30" />
      <g fill="none" stroke="#ededf0" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
        <path className="irm-b irm-bl" d="M22 16H15.5V48H22" />
        <path className="irm-b irm-br" d="M42 16H48.5V48H42" />
      </g>
      <path className="irm-ln" d="M21.5 23.5H39" stroke="#4a4a52" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <path
        className="irm-hl"
        d="M21.8 28.6c5.6-.5 13.7-.7 20.4-.2.8.1 1.2.6 1.1 1.4l-.3 4.6c-.1.8-.6 1.2-1.4 1.2-6.6.3-13.6.4-19.9.1-.8 0-1.3-.5-1.3-1.3l.1-4.5c.1-.8.5-1.2 1.3-1.3z"
        fill="#f3e15a"
      />
      <path className="irm-ln irm-ln2" d="M21.5 40.5H34" stroke="#4a4a52" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

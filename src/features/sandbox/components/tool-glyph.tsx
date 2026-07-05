import type { Tool } from "../types";

interface ToolGlyphProps {
  id: Tool;
}

export function ToolGlyph({ id }: ToolGlyphProps) {
  const common = "h-4 w-4 sm:h-[18px] sm:w-[18px]";

  switch (id) {
    case "ball":
      return <span className={`${common} rounded-full border border-current`} />;
    case "ramp":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M4 18L20 18L20 6" />
          <path d="M4 18L12 10" />
        </svg>
      );
    case "bumper":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
        </svg>
      );
    case "funnel":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M4 6h16l-6 8v4l-4 2v-6L4 6z" />
        </svg>
      );
    case "spinner":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 3v18" />
          <path d="M5.5 7.5l13 9" />
          <path d="M18.5 7.5l-13 9" />
        </svg>
      );
    case "duplicator":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="5" y="5" width="9" height="9" rx="2" />
          <rect x="10" y="10" width="9" height="9" rx="2" />
        </svg>
      );
    case "select":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M5 5l14 8-8 2-2 8-4-18z" />
        </svg>
      );
    case "rotate":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M20 12a8 8 0 1 1-2.3-5.7" />
          <path d="M20 4v6h-6" />
        </svg>
      );
    case "erase":
      return (
        <svg
          viewBox="0 0 24 24"
          className={common}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3 16l8-10 10 10-4 4H7l-4-4z" />
        </svg>
      );
    default:
      return null;
  }
}

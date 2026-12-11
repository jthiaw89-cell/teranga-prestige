"use client";

import {
  useCallback,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "../../../lib/utils";

export type AppBlockTheme = "auto" | "light" | "dark";

export const blockRoot =
  "relative flex w-full overflow-hidden bg-[var(--bjork-bg)] text-[color:var(--bjork-text)] antialiased selection:bg-[var(--bjork-accent-soft)] selection:text-[color:var(--bjork-text)]";

export const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--bjork-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--bjork-ring-offset)]";

export function useAppBlockTheme(theme: AppBlockTheme = "auto"): {
  isDark: boolean;
  style: CSSProperties;
} {
  const [docDark, setDocDark] = useState<boolean>(() => {
    if (typeof document === "undefined") return false;
    return document.documentElement.classList.contains("dark");
  });

  useEffect(() => {
    if (typeof document === "undefined") return;
    const sync = () => {
      setDocDark(document.documentElement.classList.contains("dark"));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  const isDark = theme === "dark" ? true : theme === "light" ? false : docDark;

  const style: CSSProperties =
    theme === "auto"
      ? {}
      : isDark
        ? ({
            "--bjork-bg": "#111111",
            "--bjork-surface": "#121212",
            "--bjork-surface-muted": "rgba(22, 22, 22, 0.92)",
            "--bjork-surface-hover": "#161616",
            "--bjork-surface-active": "#202020",
            "--bjork-panel": "#0d0d0d",
            "--bjork-menu": "rgba(18, 18, 18, 0.98)",
            "--bjork-field": "rgba(18, 18, 18, 0.95)",
            "--bjork-field-muted": "rgba(18, 18, 18, 0.55)",
            "--bjork-field-inset": "rgba(9, 9, 9, 0.75)",
            "--bjork-text": "#ededed",
            "--bjork-text-strong": "rgba(237, 237, 237, 0.9)",
            "--bjork-text-medium": "rgba(237, 237, 237, 0.72)",
            "--bjork-text-muted": "rgba(237, 237, 237, 0.6)",
            "--bjork-text-soft": "rgba(237, 237, 237, 0.4)",
            "--bjork-text-faint": "rgba(237, 237, 237, 0.22)",
            "--bjork-border": "rgba(232, 118, 52, 0.34)",
            "--bjork-border-strong": "rgba(236, 125, 67, 0.52)",
            "--bjork-accent": "#ec5c13",
            "--bjork-accent-soft": "rgba(236, 92, 19, 0.12)",
            "--bjork-ring-offset": "#080808",
            "--blk-accent-ink": "#fb9258",
            "--blk-accent-fill": "#ec5c13",
            "--blk-accent-fill-ink": "#fff8f0",
            "--blk-success": "#4ade80",
            "--blk-success-soft": "rgba(74, 222, 128, 0.14)",
            "--blk-warning": "#fbbf24",
            "--blk-warning-soft": "rgba(251, 191, 36, 0.14)",
            "--blk-error": "#f87171",
            "--blk-error-soft": "rgba(248, 113, 113, 0.14)",
            "--blk-chart-ghost": "rgba(237, 237, 237, 0.32)",
          } as CSSProperties)
        : ({
            "--bjork-bg": "#f7f3ea",
            "--bjork-surface": "#fffcf6",
            "--bjork-surface-muted": "rgba(250, 246, 237, 0.94)",
            "--bjork-surface-hover": "#f5efe3",
            "--bjork-surface-active": "#efe7d8",
            "--bjork-panel": "#f8f2e7",
            "--bjork-menu": "rgba(255, 252, 246, 0.98)",
            "--bjork-field": "rgba(255, 252, 246, 0.96)",
            "--bjork-field-muted": "rgba(248, 242, 231, 0.82)",
            "--bjork-field-inset": "rgba(239, 231, 216, 0.72)",
            "--bjork-text": "#171717",
            "--bjork-text-strong": "rgba(23, 23, 23, 0.9)",
            "--bjork-text-medium": "rgba(23, 23, 23, 0.72)",
            "--bjork-text-muted": "rgba(23, 23, 23, 0.56)",
            "--bjork-text-soft": "rgba(23, 23, 23, 0.46)",
            "--bjork-text-faint": "rgba(23, 23, 23, 0.22)",
            "--bjork-border": "rgba(209, 118, 62, 0.36)",
            "--bjork-border-strong": "rgba(201, 102, 44, 0.52)",
            "--bjork-accent": "#ec7d43",
            "--bjork-accent-soft": "rgba(236, 125, 67, 0.1)",
            "--bjork-ring-offset": "#f7f3ea",
            "--blk-accent-ink": "#b94e18",
            "--blk-accent-fill": "#ec7d43",
            "--blk-accent-fill-ink": "#fffcf6",
            "--blk-success": "#15803d",
            "--blk-success-soft": "rgba(22, 163, 74, 0.11)",
            "--blk-warning": "#b45309",
            "--blk-warning-soft": "rgba(217, 119, 6, 0.12)",
            "--blk-error": "#b91c1c",
            "--blk-error-soft": "rgba(220, 38, 38, 0.11)",
            "--blk-chart-ghost": "rgba(23, 23, 23, 0.34)",
          } as CSSProperties);

  return { isDark, style };
}

export function useBlockReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return reduced;
}

export function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  return width;
}

export function useAnnouncer() {
  const [message, setMessage] = useState("");

  const announce = useCallback((text: string) => {
    setMessage("");
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => setMessage(text));
    } else {
      setMessage(text);
    }
  }, []);

  const region = (
    <span className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </span>
  );

  return { announce, region };
}

export interface BlockButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
}

export function BlockButton({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...props
}: BlockButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-3.5 [&_svg]:shrink-0",
        size === "sm" ? "h-8 px-3 text-[12.5px]" : "h-9 px-3.5 text-[13px]",
        variant === "primary" &&
          "bg-[var(--blk-accent-fill)] text-[color:var(--blk-accent-fill-ink)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:opacity-95",
        variant === "secondary" &&
          "border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)] hover:bg-[var(--bjork-surface-hover)]",
        variant === "ghost" &&
          "text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
        focusRing,
        className,
      )}
    >
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: "sm" | "md";
  pressed?: boolean;
}

export function IconButton({
  label,
  size = "md",
  pressed,
  className,
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      {...props}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[9px] text-[color:var(--bjork-text-muted)] transition-colors duration-150 hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)] disabled:cursor-not-allowed disabled:opacity-35 [&_svg]:size-4",
        size === "sm" ? "size-7 [&_svg]:size-3.5" : "size-8",
        focusRing,
        className,
      )}
    >
      {children}
    </button>
  );
}

const AVATAR_TONES = [
  { bg: "rgba(236, 125, 67, 0.16)", fg: "#9a3f12" },
  { bg: "rgba(15, 157, 115, 0.14)", fg: "#0b6b4f" },
  { bg: "rgba(214, 137, 16, 0.16)", fg: "#8c5705" },
  { bg: "rgba(59, 130, 246, 0.14)", fg: "#1d4ed8" },
  { bg: "rgba(139, 92, 246, 0.14)", fg: "#6d28d9" },
];

export function InitialsAvatar({
  name,
  size = 28,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const parts = String(name || "?")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : (parts[0]?.slice(0, 2) || "?").toUpperCase();
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full border border-[color:var(--bjork-border)] font-semibold tracking-tight select-none",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        backgroundColor: tone.bg,
        color: tone.fg,
      }}
    >
      {initials}
    </span>
  );
}

export function Kbd({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-[20px] items-center justify-center rounded-[5px] border border-[color:var(--bjork-border-strong)] bg-[var(--bjork-panel)] px-1 font-mono text-[10.5px] font-medium text-[color:var(--bjork-text-muted)] transition-opacity",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function BlockDrawer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="relative z-10 flex h-full w-[264px] max-w-[85vw] flex-col border-r border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] shadow-2xl"
      >
        {children}
      </aside>
    </div>
  );
}

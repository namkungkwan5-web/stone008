import { useEffect, useRef, type ReactNode, type MouseEvent, type PointerEvent as RPointerEvent } from "react";
import { X } from "lucide-react";

export function IconButton({
  label,
  children,
  onClick,
  active,
  small,
  className,
  disabled,
  onPointerDown,
}: {
  label: string;
  children: ReactNode;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  small?: boolean;
  className?: string;
  disabled?: boolean;
  onPointerDown?: (e: RPointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ripple-host${small ? " small" : ""}${active ? " active" : ""}${className ? " " + className : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      onPointerDown={onPointerDown}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Dialog({
  title,
  icon,
  onClose,
  children,
  actions,
  wide,
  flush,
  preventBackdropClose,
}: {
  title: ReactNode;
  icon?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
  flush?: boolean;
  preventBackdropClose?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && onClose) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onClose && !preventBackdropClose) onClose();
      }}
    >
      <div className={"dialog ripple-host" + (wide ? " wide" : "")} role="dialog" aria-modal="true">
        <div className="dialog-head">
          {icon && <div className="ico">{icon}</div>}
          <h2>{title}</h2>
          {onClose && (
            <IconButton label="닫기" onClick={onClose}>
              <X size={20} />
            </IconButton>
          )}
        </div>
        <div className={"dialog-body" + (flush ? " flush" : "")}>{children}</div>
        {actions && <div className="dialog-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet ripple-host" role="dialog" aria-modal="true">
        <div className="grabber" />
        {title && <div className="sheet-title">{title}</div>}
        {children}
      </div>
    </div>
  );
}

export function MenuItem({
  icon,
  label,
  sub,
  onClick,
  danger,
  disabled,
}: {
  icon?: ReactNode;
  label: ReactNode;
  sub?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button type="button" className={"menu-item ripple-host" + (danger ? " danger" : "")} onClick={onClick} disabled={disabled}>
      <span className="mi-ic">{icon}</span>
      <span>{label}</span>
      {sub && <span className="mi-sub">{sub}</span>}
    </button>
  );
}

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={"switch" + (on ? " on" : "")}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!on);
      }}
      disabled={disabled}
    >
      <span className="knob">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5">
          <path d="M5 12l5 5L20 7" />
        </svg>
      </span>
    </button>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div className="slider-row">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ["--fill" as any]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="slider-val">{format ? format(value) : value}</span>
    </div>
  );
}

export function Progress({ value, indeterminate }: { value?: number; indeterminate?: boolean }) {
  return (
    <div className={"progress" + (indeterminate || value === undefined ? " indeterminate" : "")}>
      <div style={{ width: `${Math.round((value ?? 0) * 100)}%` }} />
    </div>
  );
}

export function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  hint,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  hint?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/** 길게 누르기 (컨텍스트 메뉴) */
export function useLongPress(onLongPress: (e: { clientX: number; clientY: number }) => void, ms = 520) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  return {
    onPointerDown: (e: RPointerEvent) => {
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        fired.current = true;
        onLongPress({ clientX: e.clientX, clientY: e.clientY });
        if (navigator.vibrate) navigator.vibrate(12);
      }, ms);
    },
    onPointerMove: (e: RPointerEvent) => {
      if (!start.current) return;
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 12) cancel();
    },
    onPointerUp: () => cancel(),
    onPointerLeave: () => cancel(),
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    wasLongPress: () => fired.current,
    cancel,
  };
  function cancel() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  }
}

/** 전역 리플 효과 (Material 3 터치 피드백) */
export function installRipple() {
  const onDown = (e: PointerEvent) => {
    const host = (e.target as HTMLElement | null)?.closest?.(".ripple-host") as HTMLElement | null;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const span = document.createElement("span");
    span.className = "ripple";
    span.style.width = span.style.height = size + "px";
    span.style.left = e.clientX - rect.left - size / 2 + "px";
    span.style.top = e.clientY - rect.top - size / 2 + "px";
    host.appendChild(span);
    setTimeout(() => span.remove(), 650);
  };
  document.addEventListener("pointerdown", onDown, { passive: true });
  return () => document.removeEventListener("pointerdown", onDown);
}

export function isFormTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

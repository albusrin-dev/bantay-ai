import {
  X,
  ChevronDown,
  CircleCheck,
  CircleX,
  TriangleAlert,
  CircleHelp,
  CircleMinus,
  ExternalLink,
  Clock3,
  BookOpenText,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { type Claim, type Verdict, time, color } from "./model";

export function Icon({
  title,
  children,
  onClick,
  active = false,
  disabled = false,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={"icon " + (active ? "on" : "")}
      aria-label={title}
      title={title}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Menu({
  children,
  label,
  up = false,
  align = "right",
  title,
}: {
  label: ReactNode;
  children: ReactNode;
  up?: boolean;
  align?: "left" | "right";
  title?: string;
}) {
  const [open, set] = useState(false),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) set(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") set(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button aria-expanded={open} title={title} onClick={() => set(!open)}>
        {label}
        <ChevronDown size={14} />
      </button>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: up ? 4 : -4 }}
          animate={{ opacity: 1, y: 0 }}
          className={"popover " + (up ? "above " : "") + align}
          onClick={(e) => {
            if ((e.target as Element).closest("button")) set(false);
          }}
        >
          {children}
        </motion.div>
      )}
    </div>
  );
}
export function Modal({
  children,
  title,
  close,
  wide = false,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label={title}
      className={wide ? "wide" : ""}
    >
      <div className="dialogin">
        <header className="flex items-center justify-between">
          <h2>{title}</h2>
          <Icon title="Close" onClick={close}>
            <X />
          </Icon>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export const verdictIcons = {
  Supported: CircleCheck,
  Contradicted: CircleX,
  Misleading: TriangleAlert,
  Unverified: CircleHelp,
  Opinion: CircleMinus,
};
export function Badge({ status }: { status: Verdict }) {
  const I = verdictIcons[status];
  return (
    <span className="badge" style={{ color: color[status] }}>
      <I size={15} />
      {status}
    </span>
  );
}
export function Evidence({
  c,
  seek,
  full = false,
}: {
  c: Claim;
  seek: (t: number) => void;
  full?: boolean;
}) {
  return (
    <div className="assessment">
      <div className="flex items-center justify-between">
        <Badge status={c.status} />
        <button className="stamp" onClick={() => seek(c.t)}>
          <Clock3 size={14} />
          {time(c.t)}
        </button>
      </div>
      <blockquote>“{c.text}”</blockquote>
      <p>{c.reason}</p>
      {c.sources.map((s, i) => (
        <div key={i}>
          <a
            className="source"
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <BookOpenText size={17} />
            <span>{s.title}</span>
            <ExternalLink size={14} />
          </a>
          {full && (
            <>
              <small>{s.date}</small>
              <p className="excerpt">{s.evidence}</p>
            </>
          )}
        </div>
      ))}
      {full && (
        <div className="notes">
          <p>
            <b>Context</b> {c.context}
          </p>
          <p>
            <b>Limitations</b> {c.limits}
          </p>
        </div>
      )}
    </div>
  );
}

"use client";
import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type PointerEventHandler,
  type FocusEventHandler,
  type KeyboardEventHandler,
} from "react";
import { createPortal } from "react-dom";
type Target = {
  onPointerEnter?: PointerEventHandler<HTMLElement>;
  onPointerLeave?: PointerEventHandler<HTMLElement>;
  onFocus?: FocusEventHandler<HTMLElement>;
  onBlur?: FocusEventHandler<HTMLElement>;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
  "aria-describedby"?: string;
};
export function Tooltip({
  label,
  children,
}: {
  label: string;
  children: ReactElement<Target>;
}) {
  const id = useId();
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    above: boolean;
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!position) return;
    const dismiss = () => setPosition(null);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [position]);
  function show(target: HTMLElement) {
    cancel();
    const rect = target.getBoundingClientRect();
    const above = rect.bottom + 50 > window.innerHeight;
    setPosition({
      left: Math.max(
        100,
        Math.min(window.innerWidth - 100, rect.left + rect.width / 2),
      ),
      top: above ? rect.top - 8 : rect.bottom + 8,
      above,
    });
  }
  function hide() {
    cancel();
    timer.current = setTimeout(() => setPosition(null), 100);
  }
  return (
    <>
      {cloneElement(children, {
        "aria-describedby":
          [children.props["aria-describedby"], position ? id : undefined]
            .filter(Boolean)
            .join(" ") || undefined,
        onPointerEnter: (event) => {
          children.props.onPointerEnter?.(event);
          if (event.pointerType !== "touch") show(event.currentTarget);
        },
        onPointerLeave: (event) => {
          children.props.onPointerLeave?.(event);
          hide();
        },
        onFocus: (event) => {
          children.props.onFocus?.(event);
          show(event.currentTarget);
        },
        onBlur: (event) => {
          children.props.onBlur?.(event);
          hide();
        },
        onKeyDown: (event) => {
          children.props.onKeyDown?.(event);
          if (event.key === "Escape") {
            cancel();
            setPosition(null);
          }
        },
      })}
      {position &&
        createPortal(
          <span
            className="icon-tooltip"
            role="tooltip"
            id={id}
            onPointerEnter={cancel}
            onPointerLeave={hide}
            style={{
              left: position.left,
              top: position.top,
              transform: position.above
                ? "translate(-50%,-100%)"
                : "translateX(-50%)",
            }}
          >
            {label}
          </span>,
          document.body,
        )}
    </>
  );
}

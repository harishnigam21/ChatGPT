import { useEffect, useRef, useState, type PointerEvent, type MouseEvent } from "react";

export function useCopyLongPress() {
  const [revealed, setRevealed] = useState(false);
  const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (press.current) window.clearTimeout(press.current.timer);
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
  }, []);

  function cancelPress(event: PointerEvent<HTMLDivElement>) {
    const active = press.current;
    if (active?.id !== event.pointerId) return;
    window.clearTimeout(active.timer);
    press.current = null;
  }

  const handlers = {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (press.current || event.pointerType !== "touch" || !event.isPrimary || !(event.target instanceof Element) ||
          event.target.closest("[data-copy-target]") !== event.currentTarget ||
          event.target.closest("a,button,input,textarea,dialog")) return;

      const timer = window.setTimeout(() => {
        setRevealed(true);
        if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
        hideTimer.current = window.setTimeout(() => setRevealed(false), 6000);
      }, 450);
      press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, timer };
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const active = press.current;
      if (active?.id === event.pointerId && Math.hypot(event.clientX - active.x, event.clientY - active.y) > 10) {
        cancelPress(event);
      }
    },
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onPointerLeave: cancelPress,
    onContextMenu(event: MouseEvent<HTMLDivElement>) {
      if (revealed && press.current && event.target instanceof Element &&
          event.target.closest("[data-copy-target]") === event.currentTarget) event.preventDefault();
    },
  };

  return { revealed, handlers };
}

/** Keyboard, drag, wheel, and touch-stick input. Nothing here knows about the game. */
export function makeInput(root: HTMLElement, canvas: HTMLElement, touch: boolean, onPress: (code: string) => void) {
  const abort = new AbortController();
  const options = { signal: abort.signal };
  const keys = new Set<string>();
  const stick = { x: 0, y: 0 };
  const look = { x: 0, y: 0 };
  const pointers = new Map<number, { x: number; y: number }>();
  let zoom = 0;

  const busy = (target: EventTarget | null) =>
    target instanceof Element && target.closest("input:not([type=checkbox]), textarea, select, dialog[open]") !== null;

  window.addEventListener("keydown", (event) => {
    if (busy(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
    const onControl = event.target instanceof Element && event.target.closest("button, a, input, summary");
    if (event.code === "Space" && onControl) return;
    // Panels scroll with the arrow keys, so leave those to a focused panel.
    if (event.code.startsWith("Arrow") && event.target instanceof Element && event.target.closest(".panel, .creator")) return;
    if (event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
    if (!event.repeat) onPress(event.code);
    keys.add(event.code);
  }, options);
  window.addEventListener("keyup", (event) => keys.delete(event.code), options);
  window.addEventListener("blur", () => keys.clear(), options);

  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener("pointerdown", (event) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture?.(event.pointerId);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, options);
  canvas.addEventListener("pointermove", (event) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    const before = pointers.size === 2 ? spread() : 0;
    if (pointers.size === 1) {
      look.x += event.clientX - pointer.x;
      look.y += event.clientY - pointer.y;
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (before) zoom += (before - spread()) * 4;
  }, options);
  const lift = (event: PointerEvent) => pointers.delete(event.pointerId);
  canvas.addEventListener("pointerup", lift, options);
  canvas.addEventListener("pointercancel", lift, options);
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoom += event.deltaY;
  }, { ...options, passive: false });

  let pad: HTMLElement | null = null;
  if (touch) {
    pad = document.createElement("div");
    pad.className = "c3-stick";
    const nub = pad.appendChild(document.createElement("i"));
    root.append(pad);
    let active: number | null = null;
    const point = (event: PointerEvent) => {
      if (event.pointerId !== active) return;
      const box = pad!.getBoundingClientRect();
      const radius = box.width / 2;
      const x = (event.clientX - box.left - radius) / radius;
      const y = (event.clientY - box.top - radius) / radius;
      const length = Math.max(1, Math.hypot(x, y));
      stick.x = x / length;
      stick.y = -y / length;
      nub.style.transform = `translate(${stick.x * radius * 0.6}px, ${-stick.y * radius * 0.6}px)`;
    };
    pad.addEventListener("pointerdown", (event) => {
      active = event.pointerId;
      pad!.setPointerCapture?.(active);
      point(event);
    }, options);
    pad.addEventListener("pointermove", point, options);
    const release = (event: PointerEvent) => {
      if (event.pointerId !== active) return;
      active = null;
      stick.x = stick.y = 0;
      nub.style.transform = "";
    };
    pad.addEventListener("pointerup", release, options);
    pad.addEventListener("pointercancel", release, options);
  }

  const down = (...codes: string[]) => (codes.some((code) => keys.has(code)) ? 1 : 0);
  return {
    /** x is right and y is forward, never longer than 1. */
    move() {
      const x = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft") + stick.x;
      const y = down("KeyW", "ArrowUp") - down("KeyS", "ArrowDown") + stick.y;
      const length = Math.max(1, Math.hypot(x, y));
      return { x: x / length, y: y / length };
    },
    running: () => down("ShiftLeft", "ShiftRight") > 0 || Math.hypot(stick.x, stick.y) > 0.95,
    /** Pixels dragged and wheel distance since the last call. */
    take() {
      const taken = { x: look.x, y: look.y, zoom };
      look.x = look.y = zoom = 0;
      return taken;
    },
    dispose() {
      abort.abort();
      pad?.remove();
    },
  };
}

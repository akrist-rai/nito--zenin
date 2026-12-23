/** Press and hold: pointer, or space/enter on the focused control. */
export const hold = (set) => (node) => {
  const on = (e) => { if (e.button > 0) return; node.setPointerCapture?.(e.pointerId); set(true); };
  const off = () => set(false);
  const down = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); set(true); } };
  const up = (e) => { if (e.key === ' ' || e.key === 'Enter') set(false); };
  const listeners = { pointerdown: on, pointerup: off, pointercancel: off, lostpointercapture: off, keydown: down, keyup: up, blur: off, contextmenu: (e) => e.preventDefault() };
  for (const [name, f] of Object.entries(listeners)) node.addEventListener(name, f);
  addEventListener('blur', off); // the window lost the pointer
  return () => { removeEventListener('blur', off); for (const [name, f] of Object.entries(listeners)) node.removeEventListener(name, f); };
};

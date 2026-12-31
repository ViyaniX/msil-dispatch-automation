// Browser-native Web Animations API keeps the decorative loop out of React renders.
export function startCarrierMotion(scene: HTMLElement) {
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  let paused = false;
  const animations: Animation[] = [];
  function add(selector: string, frames: Keyframe[], duration: number, easing = "linear") {
    for (const element of scene.querySelectorAll<HTMLElement>(selector)) {
      animations.push(element.animate(frames, {duration, easing, iterations: Infinity}));
    }
  }
  if (typeof scene.animate === "function") {
    add(".motion-land-track", [{transform:"translateX(0)"},{transform:"translateX(-50%)"}], 38000);
    add(".motion-road-track", [{transform:"translateX(0)"},{transform:"translateX(-50%)"}], 3600);
    add(".motion-truck-frame", [{transform:"translateY(0)"},{transform:"translateY(-1.5px)"},{transform:"translateY(0)"}], 1200, "ease-in-out");
    add(".motion-wheel-rotor", [{transform:"rotate(0deg)"},{transform:"rotate(360deg)"}], 680);
    add(".motion-reflection", [{opacity:0.07},{opacity:0.24},{opacity:0.07}], 4800, "ease-in-out");
  }
  function sync() {
    for (const animation of animations) {
      if (preference.matches) {
        animation.pause();
        animation.currentTime = 0;
      } else if (paused || document.hidden) {
        animation.pause();
      } else {
        animation.play();
      }
    }
  }
  preference.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  sync();
  return {
    setPaused(value: boolean) { paused = value; sync(); },
    dispose() {
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      for (const animation of animations) animation.cancel();
    },
  };
}

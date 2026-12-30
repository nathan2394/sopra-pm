const API_SRC = "https://www.youtube.com/iframe_api";

let pending = null;

/**
 * Loads YouTube's IFrame Player API once and resolves with window.YT.
 *
 * Rejects when the script is blocked or offline; an embed keeps playing
 * without it, so callers should treat it as an enhancement. A failed load is
 * forgotten, so the next caller tries again.
 */
export function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (pending) return pending;

  pending = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };

    const script = document.createElement("script");
    script.src = API_SRC;
    script.async = true;
    script.onerror = () => {
      script.remove();
      pending = null;
      reject(new Error("YouTube player API unavailable"));
    };
    document.head.appendChild(script);
  });
  return pending;
}

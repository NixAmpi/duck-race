interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}
interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function isFullscreen(): boolean {
  const doc = document as WebkitDocument;
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

/** Toggles fullscreen. Resolves to false if the browser refuses or lacks support. */
export async function toggleFullscreen(): Promise<boolean> {
  const doc = document as WebkitDocument;
  const root = document.documentElement as WebkitElement;
  try {
    if (isFullscreen()) {
      if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen();
      else await doc.webkitExitFullscreen?.();
      return true;
    }
    if (typeof root.requestFullscreen === 'function') await root.requestFullscreen();
    else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
    else return false;
    return true;
  } catch {
    return false;
  }
}

export function onFullscreenChange(listener: () => void): () => void {
  document.addEventListener('fullscreenchange', listener);
  document.addEventListener('webkitfullscreenchange', listener);
  return () => {
    document.removeEventListener('fullscreenchange', listener);
    document.removeEventListener('webkitfullscreenchange', listener);
  };
}

/** Sending a photo on to somebody, on devices that know how to. */

const NAME = 'cruisetta.jpg';

/** Whether pictures can be handed to other apps here. Pages inside other pages are not let. */
export function canShare(): boolean {
  if (window.self !== window.top || typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [new File([new Uint8Array(1)], NAME, { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
}

/** A copy of the picture with the name of the game in the corner, like a maker's mark. */
export function signed(view: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = view.width;
  copy.height = view.height;
  const c = copy.getContext('2d')!;
  c.drawImage(view, 0, 0);
  const size = Math.round(Math.min(copy.width, copy.height) * 0.075);
  c.font = `italic 600 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  c.textAlign = 'right';
  c.textBaseline = 'alphabetic';
  c.shadowColor = 'rgb(42 31 51 / 0.65)';
  c.shadowBlur = size * 0.4;
  c.fillStyle = '#fff3df';
  c.fillText('Cruisetta', copy.width - size * 0.6, copy.height - size * 0.6);
  return copy;
}

/** Hands the picture over. False if it could not be; changing one's mind is no failure. */
export async function share(picture: Blob): Promise<boolean> {
  try {
    await navigator.share({ files: [new File([picture], NAME, { type: picture.type })] });
    return true;
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError';
  }
}

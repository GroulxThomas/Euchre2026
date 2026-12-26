import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, RefreshCw, X } from 'lucide-react';
import { sfx } from './sound';

const SIZE = 320;

function toSquareJpeg(source: CanvasImageSource, width: number, height: number, mirror: boolean): string {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const side = Math.min(width, height);
  if (mirror) { ctx.translate(SIZE, 0); ctx.scale(-1, 1); }
  ctx.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export async function fileToPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That file is not a picture we can use.'); });
  try { return toSquareJpeg(bitmap, bitmap.width, bitmap.height, false); }
  finally { bitmap.close(); }
}

// Live camera needs a secure context (localhost/https); phones on LAN http fall back to the native camera picker.
export const liveCameraAvailable = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

export function PhotoFileButton({ onPhoto, onError, label = 'Upload photo', capture }: {
  onPhoto: (url: string) => void; onError: (msg: string) => void; label?: string; capture?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="btn ghost" onClick={() => { sfx.click(); input.current?.click(); }}>
        {capture ? <Camera size={18} /> : <ImagePlus size={18} />} {label}
      </button>
      <input ref={input} type="file" accept="image/*" hidden {...(capture ? { capture: 'user' } : {})}
        onChange={async e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try { onPhoto(await fileToPhoto(file)); sfx.shutter(); }
          catch (error) { onError((error as Error).message); }
        }} />
    </>
  );
}

export function CameraModal({ onCapture, onClose }: { onCapture: (url: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const [shot, setShot] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(s => { stream = s; if (video.current) { video.current.srcObject = s; void video.current.play(); } })
      .catch(() => setError('No camera found, or permission was denied. You can upload a photo or pick a character instead.'));
    return () => stream?.getTracks().forEach(t => t.stop());
  }, []);

  useEffect(() => {
    if (count === null) return;
    if (count === 0) {
      const v = video.current!;
      sfx.shutter();
      setFlash(true);
      setTimeout(() => setFlash(false), 350);
      setShot(toSquareJpeg(v, v.videoWidth, v.videoHeight, true));
      setCount(null);
      return;
    }
    sfx.beep();
    const timer = setTimeout(() => setCount(count - 1), 800);
    return () => clearTimeout(timer);
  }, [count]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal camera-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Take a photo">
        <button className="icon-btn close" onClick={onClose} aria-label="Close"><X /></button>
        <h2>Strike a pose!</h2>
        <div className="camera-frame">
          {error ? <p className="camera-error">{error}</p> : (
            <>
              <video ref={video} playsInline muted className={shot ? 'hidden' : ''} />
              {shot && <img src={shot} alt="Your photo" />}
              {count !== null && <div className="countdown" key={count}>{count}</div>}
              {flash && <div className="flash" />}
              <div className="camera-ring" />
            </>
          )}
        </div>
        <div className="row center gap">
          {!error && !shot && <button className="btn primary big" disabled={count !== null} onClick={() => setCount(3)}><Camera /> Snap it</button>}
          {shot && <>
            <button className="btn ghost" onClick={() => { sfx.click(); setShot(null); }}><RefreshCw size={18} /> Retake</button>
            <button className="btn primary big" onClick={() => { sfx.pop(); onCapture(shot); }}>Looks great</button>
          </>}
        </div>
      </div>
    </div>
  );
}

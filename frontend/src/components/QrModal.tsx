import { Download, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useEffect, useRef } from 'react';
import type { Link } from '../lib/types';
import { Button } from './ui';

/**
 * Modal dialog rendering the QR code of a short link, downloadable as PNG.
 *
 * @description The QR encodes the *short* URL, so scans are tracked like any other click and
 * the destination can be changed later without reprinting the code.
 */
export function QrModal({ link, onClose }: { link: Link; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const download = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = `pulse-${link.code}-qr.png`;
    anchor.click();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => event.target === dialogRef.current && onClose()}
      className="m-auto w-full max-w-sm rounded-2xl p-0 backdrop:bg-black/40"
      aria-labelledby="qr-title"
    >
      <div className="p-6">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 id="qr-title" className="text-lg font-semibold text-ink">
              QR code
            </h2>
            <p className="text-sm text-ink-2">{link.shortUrl}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        <div className="flex justify-center rounded-xl border border-hairline p-4">
          <QRCodeCanvas
            ref={canvasRef}
            value={link.shortUrl}
            size={1024}
            level="M"
            marginSize={2}
            style={{ width: 240, height: 240 }}
          />
        </div>
        <Button className="mt-4 w-full" onClick={download}>
          <Download className="size-4" aria-hidden />
          Download PNG
        </Button>
      </div>
    </dialog>
  );
}

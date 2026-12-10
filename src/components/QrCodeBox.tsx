import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeBox({ value, size = 148, label }: QrCodeBoxProps) {
  const [svgHtml, setSvgHtml] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setSvgHtml('');
      return;
    }
    QRCode.toString(
      value,
      {
        type: 'svg',
        margin: 1,
        width: size,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err, svg) => {
        if (!active) return;
        if (err || !svg) {
          setSvgHtml('');
        } else {
          setSvgHtml(svg);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!svgHtml) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white text-xs text-slate-400"
        style={{ width: size, height: size }}
      >
        —
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div
        className="rounded-lg bg-white p-2 border border-slate-200 dark:border-slate-700"
        style={{ width: size + 16, height: size + 16 }}
        aria-label={label || 'QR Code'}
        dangerouslySetInnerHTML={{ __html: svgHtml }}
      />
      {label ? <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span> : null}
    </div>
  );
}

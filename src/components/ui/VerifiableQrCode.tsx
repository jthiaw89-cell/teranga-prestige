import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

export function buildAttestationVerifyUrl(code: string): string {
  const cleanCode = code.trim();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/#/verifier-attestation/${encodeURIComponent(cleanCode)}`;
}

export function buildAttendanceQrPortalUrl(signedToken: string): string {
  const cleanToken = signedToken.trim();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/#/pointage-qr?token=${encodeURIComponent(cleanToken)}`;
}

interface VerifiableQrCodeProps {
  code: string;
  urlOverride?: string;
  size?: number;
  className?: string;
  onReadyDataUrl?: (dataUrl: string) => void;
}

/**
 * Génère un véritable QR Code ISO/IEC 18004 scannable par n'importe quel smartphone,
 * pointant vers la page de vérification d'authenticité ou le portail de pointage sécurisé.
 */
export const VerifiableQrCode: React.FC<VerifiableQrCodeProps> = ({
  code,
  urlOverride,
  size = 120,
  className = '',
  onReadyDataUrl,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const onReadyRef = useRef(onReadyDataUrl);
  onReadyRef.current = onReadyDataUrl;
  const targetUrl = urlOverride || buildAttestationVerifyUrl(code);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: Math.max(size * 2, 260),
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0B1F3A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          onReadyRef.current?.(url);
        }
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [targetUrl, size]);

  return (
    <div
      className={`inline-flex items-center justify-center p-2 bg-white border border-gray-200 dark:border-gray-700 rounded-xl shadow-xs shrink-0 ${className}`}
      style={{ width: size + 16, height: size + 16 }}
      title={`QR Code sécurisé : ${code}`}
    >
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR Code sécurisé ${code}`}
          width={size}
          height={size}
          className="block rounded-md object-contain"
        />
      ) : (
        <div
          className="bg-slate-100 rounded-md flex items-center justify-center text-[10px] font-mono text-slate-400"
          style={{ width: size, height: size }}
        >
          QR...
        </div>
      )}
    </div>
  );
};

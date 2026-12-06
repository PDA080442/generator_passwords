import qrcode from 'qrcode-generator';

/** QR на клиенте (ФТ-21.2, ADR-022: qrcode-generator, MIT). Байтовый режим UTF-8. */
export function qrMatrix(text: string): boolean[][] {
  const prev = qrcode.stringToBytes;
  qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s));
  try {
    const qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    return Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (_, c) => qr.isDark(r, c)),
    );
  } finally {
    qrcode.stringToBytes = prev;
  }
}

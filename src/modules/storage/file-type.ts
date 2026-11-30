export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export type DetectedFileType = {
  mime: 'application/pdf' | 'image/jpeg' | 'image/png';
  ext: 'pdf' | 'jpg' | 'png';
};

const SIGNATURES: { bytes: number[]; type: DetectedFileType }[] = [
  {
    bytes: [0x25, 0x50, 0x44, 0x46, 0x2d],
    type: { mime: 'application/pdf', ext: 'pdf' },
  }, // %PDF-
  { bytes: [0xff, 0xd8, 0xff], type: { mime: 'image/jpeg', ext: 'jpg' } },
  {
    bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    type: { mime: 'image/png', ext: 'png' },
  },
];

/** Detects PDF / JPEG / PNG by magic bytes; the client-declared MIME type is ignored. */
export function detectFileType(content: Buffer): DetectedFileType | null {
  const match = SIGNATURES.find(({ bytes }) =>
    bytes.every((byte, i) => content[i] === byte),
  );
  return match?.type ?? null;
}

export const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
};

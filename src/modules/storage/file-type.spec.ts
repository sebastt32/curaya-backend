import { detectFileType, MAX_UPLOAD_BYTES } from './file-type.js';

describe('detectFileType', () => {
  it('recognises PDF, JPEG and PNG by magic bytes', () => {
    expect(detectFileType(Buffer.from('%PDF-1.7\n...'))).toEqual({
      mime: 'application/pdf',
      ext: 'pdf',
    });
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toEqual(
      { mime: 'image/jpeg', ext: 'jpg' },
    );
    expect(
      detectFileType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
      ),
    ).toEqual({ mime: 'image/png', ext: 'png' });
  });

  it('rejects other content even if it claims to be a PDF', () => {
    expect(detectFileType(Buffer.from('<html>%PDF-'))).toBeNull();
    expect(detectFileType(Buffer.from('MZ\x90\x00'))).toBeNull();
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });

  it('caps uploads at 5 MB', () => {
    expect(MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
  });
});

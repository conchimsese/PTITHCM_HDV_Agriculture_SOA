import { describe, expect, it } from 'vitest';
import {
  base64ToUint8Array,
  createNativeMultipartImagePart,
  detectImageMimeFromBytes,
  extractGatewayApiPath,
  normalizeImageFileName,
  normalizeImageMime,
  resolveGatewayMediaUri,
  uint8ArrayToBase64,
} from './mediaUrl';

describe('mobile mediaUrl utilities', () => {
  const gatewayUrl = 'http://192.168.1.172:8090';

  describe('resolveGatewayMediaUri', () => {
    it('rewrites localhost/loopback/emulator gateway media URLs to configured gatewayUrl', () => {
      expect(
        resolveGatewayMediaUri(
          'http://localhost:8080/api/v1/listings/media/01a29ed5-4b7a-7cca-a260-a45fc17330bd',
          gatewayUrl,
        ),
      ).toBe(
        'http://192.168.1.172:8090/api/v1/listings/media/01a29ed5-4b7a-7cca-a260-a45fc17330bd',
      );
      expect(
        resolveGatewayMediaUri('http://127.0.0.1:8080/api/v1/listings/media/abc?v=1', gatewayUrl),
      ).toBe('http://192.168.1.172:8090/api/v1/listings/media/abc?v=1');
      expect(
        resolveGatewayMediaUri('http://10.0.2.2:18080/api/v1/listings/media/xyz', gatewayUrl),
      ).toBe('http://192.168.1.172:8090/api/v1/listings/media/xyz');
    });

    it('resolves relative API paths against gatewayUrl', () => {
      expect(resolveGatewayMediaUri('/api/v1/conversations/1/media/2', gatewayUrl)).toBe(
        'http://192.168.1.172:8090/api/v1/conversations/1/media/2',
      );
      expect(resolveGatewayMediaUri('api/v1/users/me/avatar', `${gatewayUrl}/`)).toBe(
        'http://192.168.1.172:8090/api/v1/users/me/avatar',
      );
    });

    it('preserves external HTTPS URLs unchanged', () => {
      const external = 'https://cdn.example.com/images/rice.jpg';
      expect(resolveGatewayMediaUri(external, gatewayUrl)).toBe(external);
    });
  });

  describe('extractGatewayApiPath', () => {
    it('extracts API paths from relative, loopback, and gateway-origin URLs', () => {
      expect(extractGatewayApiPath('/api/v1/conversations/a/media/b', gatewayUrl)).toBe(
        '/api/v1/conversations/a/media/b',
      );
      expect(
        extractGatewayApiPath(
          'http://localhost:8080/api/v1/conversations/a/media/b?x=1',
          gatewayUrl,
        ),
      ).toBe('/api/v1/conversations/a/media/b?x=1');
      expect(
        extractGatewayApiPath('http://192.168.1.172:8090/api/v1/users/me/avatar', gatewayUrl),
      ).toBe('/api/v1/users/me/avatar');
    });

    it('returns null for external URLs', () => {
      expect(
        extractGatewayApiPath('https://cdn.example.com/api/v1/fake.jpg', gatewayUrl),
      ).toBeNull();
    });
  });

  describe('normalizeImageMime and normalizeImageFileName', () => {
    it('maps image/jpg to image/jpeg and infers from extension when missing', () => {
      expect(normalizeImageMime('image/jpg')).toBe('image/jpeg');
      expect(normalizeImageMime(undefined, 'photo.PNG')).toBe('image/png');
      expect(normalizeImageMime(null, null, 'file:///tmp/test.webp')).toBe('image/webp');
      expect(normalizeImageMime(null, null, 'content://media/external/images/42')).toBe(
        'image/jpeg',
      );
    });

    it('normalizes filenames with matching extension', () => {
      expect(normalizeImageFileName(undefined, 'image/png', 'chat')).toBe('chat.png');
      expect(normalizeImageFileName('dir/photo', 'image/jpeg', 'chat')).toBe('dir_photo.jpg');
      expect(normalizeImageFileName('existing.jpg', 'image/jpeg', 'chat')).toBe('existing.jpg');
    });
  });

  describe('base64 and magic byte helpers', () => {
    it('round-trips arbitrary bytes cleanly', () => {
      const input = new Uint8Array([0, 1, 2, 127, 128, 254, 255, 42]);
      const encoded = uint8ArrayToBase64(input);
      expect(base64ToUint8Array(encoded)).toEqual(input);
      expect(base64ToUint8Array(`data:image/png;base64,${encoded}`)).toEqual(input);
    });

    it('detects JPEG, PNG, and WebP magic bytes', () => {
      expect(detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
      expect(
        detectImageMimeFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      ).toBe('image/png');
      expect(
        detectImageMimeFromBytes(
          new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
        ),
      ).toBe('image/webp');
    });
  });

  describe('createNativeMultipartImagePart', () => {
    it('creates an Expo-fetch-compatible part whose bytes() returns decoded Uint8Array', async () => {
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
      const part = createNativeMultipartImagePart({
        uri: 'file:///cache/sample.png',
        type: 'image/png',
        name: 'sample.png',
        base64: uint8ArrayToBase64(pngBytes),
      });
      expect(part.uri).toBe('file:///cache/sample.png');
      expect(part.type).toBe('image/png');
      expect(part.name).toBe('sample.png');
      expect(await part.bytes()).toEqual(pngBytes);
    });
  });
});

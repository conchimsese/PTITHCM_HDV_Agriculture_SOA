import { getSession, setSession } from '@agri/api-client';
import { env } from '../config/env';
import { queryClient, refreshAccessToken } from './runtime';

export async function privateRequest(path: string, body?: FormData, signal?: AbortSignal) {
  if (!/^\/api\/v1\//.test(path) || path.includes('..') || path.includes('\\'))
    throw Error('Đường dẫn ảnh không hợp lệ');
  const token = getSession()?.tokens?.accessToken;
  if (!token) throw Error('Vui lòng đăng nhập');

  const send = (bearerToken: string) =>
    fetch(env.gatewayUrl.replace(/\/$/, '') + path, {
      method: body ? 'POST' : 'GET',
      body,
      signal,
      credentials: 'omit',
      headers: { Authorization: 'Bearer ' + bearerToken },
    });

  let activeToken = token;
  let result = await send(activeToken);
  if (result.status === 401) {
    const refreshedToken = await refreshAccessToken(activeToken);
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    if (refreshedToken) {
      activeToken = refreshedToken;
      result = await send(activeToken);
    }
    if (result.status === 401 && getSession()?.tokens?.accessToken === activeToken) {
      queryClient.clear();
      setSession(null);
    }
  }
  if (!result.ok) {
    const value: unknown = await result.json().catch(() => null);
    throw Error(
      value && typeof value === 'object' && 'message' in value
        ? String(value.message)
        : 'Không tải được ảnh (' + result.status + ')',
    );
  }
  return result;
}
export async function uploadImage(path: string, file: File, description?: string) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MiB');
  const body = new FormData();
  body.append('file', file);
  if (description) body.append('description', description);
  const data: unknown = await (await privateRequest(path, body)).json();
  if (!data || typeof data !== 'object') throw Error('Phản hồi ảnh không hợp lệ');
  return data;
}

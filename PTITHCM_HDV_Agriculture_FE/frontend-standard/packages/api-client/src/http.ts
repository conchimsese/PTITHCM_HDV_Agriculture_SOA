import type { z } from 'zod';
import { apiErrorSchema } from '@agri/contracts';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public traceId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
const localizedErrors: Record<string, string> = {
  INVALID_CREDENTIALS: 'Tên đăng nhập hoặc mật khẩu không đúng.',
  ACCOUNT_ALREADY_EXISTS: 'Số điện thoại, email hoặc tên đăng nhập này đã được sử dụng.',
  ACCOUNT_NOT_ACTIVE: 'Tài khoản chưa hoạt động hoặc đang bị khóa.',
  ACCOUNT_NOT_FOUND: 'Không tìm thấy tài khoản.',
  EMAIL_NOT_VERIFIED: 'Bạn cần xác minh địa chỉ email trước khi đăng nhập.',
  INVALID_OTP: 'Mã xác minh không đúng hoặc đã hết hạn.',
  OTP_INVALID_OR_EXPIRED: 'Mã xác minh không đúng hoặc đã hết hạn.',
  SMS_DELIVERY_UNAVAILABLE: 'Không gửi được tin nhắn SMS xác minh. Vui lòng thử lại sau.',
  EMAIL_DELIVERY_UNAVAILABLE: 'Không gửi được email xác minh. Vui lòng thử lại sau.',
  GOOGLE_AUTH_DISABLED: 'Google Sign-In chưa được kích hoạt trên máy chủ (thiếu GOOGLE_CLIENT_ID).',
  GOOGLE_TOKEN_INVALID: 'Phiên xác thực Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
  GOOGLE_ROLE_REQUIRED:
    'Vui lòng chọn vai trò Nhà nông hoặc Thương lái để hoàn tất đăng ký Google.',
  GOOGLE_ADMIN_NOT_ALLOWED: 'Tài khoản quản trị không hỗ trợ đăng nhập bằng Google.',
  SNAPSHOT_INCOMPLETE:
    'Mùa vụ chưa có đủ dữ liệu để đăng bán. Hãy kiểm tra giống lúa, sản lượng và vị trí ruộng.',
  LISTING_HAS_ACCEPTED_OFFER:
    'Bài đăng đã có báo giá được chấp nhận nên không thể chỉnh sửa hoặc hủy.',
  LISTING_NOT_EDITABLE: 'Bài đăng không còn ở trạng thái đang mở nên không thể chỉnh sửa hoặc hủy.',
  LISTING_NOT_OPEN: 'Bài đăng đã bị hủy hoặc không còn mở nhận báo giá.',
  LISTING_ALREADY_SOLD: 'Bài đăng đã được bán hoàn tất.',
  LISTING_ALREADY_EXISTS: 'Thửa ruộng và mùa vụ này đã có một bài đăng đang hoạt động.',
  LISTING_ALREADY_COMMITTED: 'Bài đăng đã có thương lái đặt cọc.',
  OFFER_STATE_CONFLICT: 'Trạng thái báo giá đã thay đổi. Vui lòng kiểm tra lại.',
  LISTING_NOT_AVAILABLE:
    'Bài bán lúa này đã có thương lái đặt cọc hoặc không còn mở nhận hợp đồng.',
  OFFER_NOT_ACCEPTED: 'Báo giá chưa được nông dân chấp nhận nên chưa thể lập hợp đồng.',
  OFFER_PARTICIPANT_MISMATCH: 'Thông tin nông dân hoặc thương lái không khớp với báo giá.',
  DEPENDENCY_UNAVAILABLE: 'Một dịch vụ đang tạm gián đoạn. Vui lòng thử lại sau.',
};

const localizedStatuses: Record<number, string> = {
  400: 'Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại.',
  401: 'Bạn cần đăng nhập lại để tiếp tục.',
  403: 'Tài khoản của bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu yêu cầu.',
  409: 'Dữ liệu đã thay đổi hoặc thao tác đã được thực hiện. Hãy tải lại và kiểm tra trạng thái.',
  413: 'Tệp tải lên vượt quá dung lượng cho phép.',
  415: 'Định dạng tệp không được hỗ trợ.',
  422: 'Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại.',
  429: 'Bạn thao tác quá nhanh. Vui lòng đợi rồi thử lại.',
};

function localizedResponseError(status: number, code: string): string {
  return (
    localizedErrors[code] ??
    localizedStatuses[status] ??
    (status >= 500
      ? 'Máy chủ đang gặp lỗi. Vui lòng thử lại sau.'
      : 'Không thực hiện được yêu cầu. Vui lòng thử lại.')
  );
}

export type ApiClient = ReturnType<typeof createApiClient>;
type Options<T> = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  responseType?: 'blob' | 'arrayBuffer';
  signal?: AbortSignal;
  timeoutMs?: number;
  auth?: boolean;
  schema?: z.ZodType<T>;
  idempotencyKey?: string;
};
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
export function createApiClient(config: {
  baseUrl: string;
  getAccessToken: () => string | undefined;
  refreshAccessToken?: (sentToken: string | undefined) => Promise<string | null>;
  onUnauthorized?: (sentToken: string | undefined) => void;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}) {
  if (config.baseUrl && !/^https?:\/\/[^?#]+$/.test(config.baseUrl)) {
    throw new Error('Gateway phải là HTTP(S) origin, không chứa query hoặc fragment.');
  }
  const baseUrl = config.baseUrl.replace(/\/$/, '');
  const defaultTimeoutMs = config.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  return {
    async request<T = void>(path: string, options: Options<T> = {}): Promise<T> {
      if (!/^\/api\/v1\//.test(path) || path.includes('..') || path.includes('\\')) {
        throw new Error('Chỉ gọi API public /api/v1/ qua Gateway.');
      }
      const executeFetch = async (bearerToken: string | undefined): Promise<Response> => {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (options.auth !== false && bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
        if (options.body !== undefined && !options.formData)
          headers['Content-Type'] = 'application/json';
        if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

        const controller = new AbortController();
        const callerSignal = options.signal;
        let timedOut = false;
        const onCallerAbort = () => controller.abort(callerSignal?.reason);
        if (callerSignal) {
          if (callerSignal.aborted) {
            controller.abort(callerSignal.reason);
          } else {
            callerSignal.addEventListener('abort', onCallerAbort, { once: true });
          }
        }
        const effectiveTimeoutMs = options.timeoutMs ?? defaultTimeoutMs;
        const timeoutId =
          effectiveTimeoutMs > 0 && !callerSignal?.aborted
            ? setTimeout(() => {
                timedOut = true;
                controller.abort();
              }, effectiveTimeoutMs)
            : undefined;

        try {
          return await (config.fetchImpl ?? fetch)(`${baseUrl}${path}`, {
            method: options.method ?? 'GET',
            headers,
            body:
              options.formData ??
              (options.body === undefined ? undefined : JSON.stringify(options.body)),
            signal: controller.signal,
            credentials: 'omit',
          });
        } catch (error) {
          if (callerSignal?.aborted && !timedOut) throw error;
          throw new ApiError(
            0,
            'NETWORK_ERROR',
            'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.',
          );
        } finally {
          if (timeoutId !== undefined) clearTimeout(timeoutId);
          if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort);
        }
      };

      let activeToken = config.getAccessToken();
      let response = await executeFetch(activeToken);
      if (response.status === 401 && options.auth !== false) {
        if (activeToken && path !== '/api/v1/auth/logout' && config.refreshAccessToken) {
          const refreshedToken = await config.refreshAccessToken(activeToken);
          if (options.signal?.aborted) {
            throw options.signal.reason ?? new DOMException('Aborted', 'AbortError');
          }
          if (refreshedToken) {
            activeToken = refreshedToken;
            response = await executeFetch(activeToken);
            if (response.status === 401) config.onUnauthorized?.(activeToken);
          } else {
            config.onUnauthorized?.(activeToken);
          }
        } else {
          config.onUnauthorized?.(activeToken);
        }
      }
      if (response.status === 204 && response.ok) return undefined as T;
      if (response.ok && options.responseType === 'blob') return (await response.blob()) as T;
      if (response.ok && options.responseType === 'arrayBuffer')
        return (await response.arrayBuffer()) as T;
      const raw = await response.text();
      let data: unknown;
      try {
        data = raw ? JSON.parse(raw) : undefined;
      } catch {
        throw new ApiError(
          response.status,
          'INVALID_RESPONSE',
          'Máy chủ phản hồi không đúng định dạng. Vui lòng thử lại.',
        );
      }
      if (!response.ok) {
        const parsed = apiErrorSchema.safeParse(data);
        throw new ApiError(
          response.status,
          parsed.success ? parsed.data.code : 'HTTP_ERROR',
          localizedResponseError(response.status, parsed.success ? parsed.data.code : 'HTTP_ERROR'),
          parsed.success ? parsed.data.traceId : undefined,
        );
      }
      if (!options.schema) return data as T;
      const parsed = options.schema.safeParse(data);
      if (!parsed.success)
        throw new ApiError(
          response.status,
          'INVALID_RESPONSE',
          'Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại.',
        );
      return parsed.data;
    },
  };
}

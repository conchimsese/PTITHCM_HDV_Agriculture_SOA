import { useCallback, useEffect, useRef, useState } from 'react';
import type { TokenPair } from '@agri/contracts';
import { tokenPairSchema } from '@agri/contracts';
import { ApiError } from '@agri/api-client';
import { http } from '../../../shared/api/runtime';
import { env } from '../../../shared/config/env';
import { UiIcon } from '../../../shared/ui/UiIcon';

type GoogleIdentity = {
  initialize: (options: {
    client_id: string;
    callback: (response: { credential: string }) => void;
  }) => void;
  renderButton: (element: HTMLElement, options: Record<string, string | number>) => void;
};
declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

let sdkPromise: Promise<GoogleIdentity> | undefined;
function loadGoogle() {
  if (window.google) return Promise.resolve(window.google.accounts.id);
  if (!sdkPromise) {
    sdkPromise = new Promise<GoogleIdentity>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () =>
        window.google
          ? resolve(window.google.accounts.id)
          : reject(new Error('Không tải được Google.'));
      script.onerror = () => {
        script.remove();
        sdkPromise = undefined;
        reject(new Error('Không kết nối được Google. Vui lòng tải lại trang.'));
      };
      document.head.append(script);
    });
  }
  return sdkPromise;
}

export function GoogleSignIn({
  onSuccess,
  disabled,
  mode = 'login',
  role,
  active = true,
}: {
  onSuccess: (tokens: TokenPair) => void;
  disabled: boolean;
  mode?: 'login' | 'register';
  role?: 'FARMER' | 'TRADER';
  active?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onSuccess);
  const modeRef = useRef(mode);
  const roleRef = useRef(role);
  const activeRef = useRef(true);
  const [prevActive, setPrevActive] = useState(active);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingCredential, setPendingCredential] = useState<string | null>(null);
  const configured = Boolean(env.googleClientId && env.googleLoginPath);

  if (prevActive !== active) {
    setPrevActive(active);
    if (!active) {
      setPendingCredential(null);
      setError('');
    }
  }

  useEffect(() => {
    callback.current = onSuccess;
  }, [onSuccess]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    roleRef.current = role;
  }, [role]);
  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  const submitCredential = useCallback(
    async (credential: string, chosenRole?: 'FARMER' | 'TRADER') => {
      setBusy(true);
      setError('');
      try {
        const tokens = await http.request(env.googleLoginPath, {
          method: 'POST',
          auth: false,
          body: { credential, ...(chosenRole ? { role: chosenRole } : {}) },
          schema: tokenPairSchema,
        });
        if (!activeRef.current) return;
        setPendingCredential(null);
        callback.current(tokens);
      } catch (reason: unknown) {
        if (!activeRef.current) return;
        if (reason instanceof ApiError && reason.code === 'GOOGLE_ROLE_REQUIRED') {
          setPendingCredential(credential);
          return;
        }
        setError(reason instanceof Error ? reason.message : 'Xác thực Google thất bại.');
      } finally {
        if (activeRef.current) setBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!configured || !active) return;
    let mounted = true;
    void loadGoogle()
      .then((google) => {
        if (!mounted || !container.current) return;
        container.current.innerHTML = '';
        google.initialize({
          client_id: env.googleClientId,
          callback: (response) => {
            if (!mounted) return;
            const initialRole = modeRef.current === 'register' ? roleRef.current : undefined;
            void submitCredential(response.credential, initialRole);
          },
        });
        google.renderButton(container.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: mode === 'register' ? 'signup_with' : 'signin_with',
          locale: 'vi',
          width: 320,
        });
      })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? reason.message : 'Không tải được Google.');
      });
    return () => {
      mounted = false;
    };
  }, [configured, active, mode, submitCredential]);

  const fallbackLabel = mode === 'register' ? 'Đăng ký bằng Google' : 'Đăng nhập bằng Google';

  if (pendingCredential) {
    return (
      <div className="google-role-prompt" role="region" aria-label="Chọn vai trò đăng ký Google">
        <p className="google-role-title">Chọn vai trò để hoàn tất đăng ký</p>
        <div className="google-role-actions">
          <button
            type="button"
            className="google-role-btn"
            disabled={disabled || busy}
            onClick={() => void submitCredential(pendingCredential, 'FARMER')}
          >
            <UiIcon name="farmer" size={16} /> Nhà nông
          </button>
          <button
            type="button"
            className="google-role-btn"
            disabled={disabled || busy}
            onClick={() => void submitCredential(pendingCredential, 'TRADER')}
          >
            <UiIcon name="trader" size={16} /> Thương lái
          </button>
        </div>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => {
            setPendingCredential(null);
            setError('');
          }}
        >
          Hủy
        </button>
        {busy && (
          <p role="status" className="field-hint">
            Đang tạo tài khoản…
          </p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="google-section">
      {configured ? (
        <div inert={disabled || busy} aria-busy={busy} className="google-button" ref={container} />
      ) : (
        <button
          className="google-fallback"
          type="button"
          disabled={disabled}
          onClick={() =>
            setError(
              'Chưa cấu hình VITE_GOOGLE_CLIENT_ID / GOOGLE_CLIENT_ID. Thêm Client ID từ Google Cloud Console để kích hoạt.',
            )
          }
        >
          <span className="google-g" aria-hidden="true">
            G
          </span>
          {fallbackLabel}
        </button>
      )}
      {busy && (
        <p role="status" className="field-hint">
          Đang xác thực với Google…
        </p>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageResizeMode,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import { colors, radius } from '@agri/design-tokens';
import { http } from '../api/runtime';
import {
  detectImageMimeFromBytes,
  extractGatewayApiPath,
  resolveGatewayMediaUri,
  uint8ArrayToBase64,
} from '../utils/mediaUrl';
import { useSession } from '../../features/users/hooks/useUsers';

const MAX_CACHE_ENTRIES = 60;
const dataUriCache = new Map<string, string>();

function setCachedDataUri(key: string, value: string): void {
  if (dataUriCache.has(key)) {
    dataUriCache.delete(key);
  } else if (dataUriCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = dataUriCache.keys().next().value;
    if (oldestKey !== undefined) {
      dataUriCache.delete(oldestKey);
    }
  }
  dataUriCache.set(key, value);
}

export function seedAuthenticatedImageCache(
  accountId: string,
  path: string,
  dataUri: string,
): void {
  const apiPath = extractGatewayApiPath(path);
  if (!apiPath || !accountId) return;
  setCachedDataUri(`${accountId}:${apiPath}`, dataUri);
}

export interface AuthenticatedImageProps {
  path: string;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  accessibilityLabel?: string;
  onError?: () => void;
  fallback?: ReactNode;
  retryable?: boolean;
}

export function AuthenticatedImage({
  path,
  style,
  resizeMode = 'cover',
  accessibilityLabel,
  onError,
  fallback,
  retryable = false,
}: AuthenticatedImageProps) {
  const session = useSession();
  const accountId = session?.accountId;
  const hasToken = Boolean(session?.tokens?.accessToken);
  const apiPath = extractGatewayApiPath(path);
  const cacheKey = apiPath && accountId ? `${accountId}:${apiPath}` : null;

  const [retryCount, setRetryCount] = useState(0);
  const [dataUri, setDataUri] = useState<string | null>(() =>
    cacheKey ? (dataUriCache.get(cacheKey) ?? null) : null,
  );
  const [failed, setFailed] = useState(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (!apiPath || !cacheKey || !hasToken) {
      setDataUri(null);
      setFailed(false);
      return;
    }

    const cached = dataUriCache.get(cacheKey);
    if (cached && retryCount === 0) {
      setDataUri(cached);
      setFailed(false);
      return;
    }

    const controller = new AbortController();
    setFailed(false);
    setDataUri(null);

    void http
      .request<ArrayBuffer>(apiPath, {
        responseType: 'arrayBuffer',
        signal: controller.signal,
      })
      .then((buffer) => {
        if (controller.signal.aborted) return;
        const bytes = new Uint8Array(buffer);
        const mime = detectImageMimeFromBytes(bytes);
        const nextUri = `data:${mime};base64,${uint8ArrayToBase64(bytes)}`;
        setCachedDataUri(cacheKey, nextUri);
        setDataUri(nextUri);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFailed(true);
        onErrorRef.current?.();
      });

    return () => {
      controller.abort();
    };
  }, [apiPath, cacheKey, hasToken, retryCount]);

  if (!apiPath) {
    return (
      <Image
        accessibilityLabel={accessibilityLabel}
        source={{ uri: resolveGatewayMediaUri(path) }}
        style={style}
        resizeMode={resizeMode}
        onError={onError}
      />
    );
  }

  if (dataUri) {
    return (
      <Image
        accessibilityLabel={accessibilityLabel}
        source={{ uri: dataUri }}
        style={style}
        resizeMode={resizeMode}
      />
    );
  }

  if (failed) {
    if (fallback !== undefined) {
      return <>{fallback}</>;
    }
    const content = (
      <View style={[styles.placeholder, style]}>
        <Text style={styles.errorText}>
          {retryable ? 'Không tải được ảnh · Chạm để thử lại' : 'Không tải được ảnh'}
        </Text>
      </View>
    );
    if (!retryable) return content;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Thử tải lại ảnh"
        onPress={() => setRetryCount((count) => count + 1)}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View style={[styles.placeholder, style]}>
      <ActivityIndicator size="small" color={colors.brand700} />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.control,
    padding: 8,
  },
  errorText: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
  },
});

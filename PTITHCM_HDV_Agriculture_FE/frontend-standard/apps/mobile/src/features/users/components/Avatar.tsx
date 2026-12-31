import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { colors } from '@agri/design-tokens';
import { userMediaPath, type PrivateProfile } from '@agri/contracts';
import {
  AuthenticatedImage,
  seedAuthenticatedImageCache,
} from '../../../shared/ui/AuthenticatedImage';
import { Action, Banner, ui } from '../../../shared/ui/Screen';
import {
  base64ToUint8Array,
  createNativeMultipartImagePart,
  normalizeImageFileName,
  normalizeImageMime,
} from '../../../shared/utils/mediaUrl';
import { usersApi, useSession } from '../hooks/useUsers';

function initialsOf(name?: string) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({
  path,
  name,
  editable = false,
  hideImage = false,
  size = 72,
}: {
  path: string | null;
  name?: string;
  editable?: boolean;
  hideImage?: boolean;
  size?: number;
}) {
  const session = useSession();
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (data: FormData) => usersApi.uploadAvatar(data),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['users', session?.accountId, 'me'] });
      void client.invalidateQueries({ queryKey: ['users', session?.accountId, 'public'] });
    },
  });
  const mediaPath = userMediaPath(path);

  async function pick() {
    setError('');
    setPicking(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error('Vui lòng cấp quyền truy cập thư viện ảnh để đổi ảnh đại diện.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
        base64: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mime = normalizeImageMime(asset.mimeType, asset.fileName, asset.uri);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime))
        throw new Error('Chọn ảnh JPEG, PNG hoặc WebP.');
      const byteSize = asset.base64
        ? base64ToUint8Array(asset.base64).byteLength
        : (asset.fileSize ?? 0);
      if (byteSize > 5 * 1024 * 1024) throw new Error('Ảnh đại diện tối đa 5 MiB.');
      const form = new FormData();
      form.append(
        'file',
        createNativeMultipartImagePart({
          uri: asset.uri,
          type: mime,
          name: normalizeImageFileName(asset.fileName, mime, 'avatar'),
          base64: asset.base64,
        }),
      );
      const uploaded = await mutation.mutateAsync(form);
      if (session?.accountId) {
        if (asset.base64) {
          seedAuthenticatedImageCache(
            session.accountId,
            uploaded.avatarUrl,
            `data:${mime};base64,${asset.base64}`,
          );
        }
        client.setQueryData<PrivateProfile>(['users', session.accountId, 'me'], (prev) => {
          if (!prev) return prev;
          if (prev.role === 'FARMER') {
            return { ...prev, profile: { ...prev.profile, avatarUrl: uploaded.avatarUrl } };
          }
          if (prev.role === 'TRADER') {
            return { ...prev, profile: { ...prev.profile, avatarUrl: uploaded.avatarUrl } };
          }
          return prev;
        });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không tải được ảnh.');
    } finally {
      setPicking(false);
    }
  }

  const fallbackAvatar = (
    <View
      accessibilityLabel={`Ảnh đại diện mặc định của ${name ?? 'người dùng'}`}
      style={[styles.fallback, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Text style={[styles.initials, { fontSize: Math.round(size * 0.34) }]}>
        {initialsOf(name)}
      </Text>
    </View>
  );

  return (
    <View style={styles.wrap}>
      {!hideImage &&
        (mediaPath && session?.tokens ? (
          <AuthenticatedImage
            accessibilityLabel="Ảnh đại diện"
            path={mediaPath}
            style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
            fallback={fallbackAvatar}
            onError={() => setError('Không tải được ảnh đại diện.')}
          />
        ) : (
          fallbackAvatar
        ))}
      {editable && (
        <View style={styles.actions}>
          <Action
            title={picking ? 'Đang tải…' : 'Đổi ảnh đại diện'}
            secondary
            compact
            busy={picking}
            onPress={() => void pick()}
          />
          <Text style={ui.caption}>JPEG, PNG, WebP · tối đa 5 MiB</Text>
        </View>
      )}
      {error ? <Banner message={error} tone="error" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  avatar: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  fallback: {
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: colors.brand900,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  actions: { gap: 6, alignItems: 'flex-start' },
});

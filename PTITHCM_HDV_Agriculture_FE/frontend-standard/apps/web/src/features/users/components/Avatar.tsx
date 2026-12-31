import { useMutation, useQueryClient } from '@tanstack/react-query';
import { userMediaPath, type PrivateProfile } from '@agri/contracts';
import { useAvatarUrl, usersApi, useSession } from '../hooks/useUsers';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_SIZE = 512;

async function cropAvatarToSquare(file: File): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = objectUrl;
    });
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (width <= 0 || height <= 0) return file;

    const side = Math.min(width, height);
    const sx = Math.round((width - side) / 2);
    const sy = height > width ? Math.round((height - side) * 0.25) : 0;
    const outSize = Math.min(side, AVATAR_SIZE);

    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    if (outMime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outSize, outSize);
    }
    ctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outMime, outMime === 'image/jpeg' ? 0.9 : undefined),
    );
    if (!blob || blob.size > MAX_AVATAR_BYTES) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'avatar';
    const ext = outMime === 'image/png' ? '.png' : '.jpg';
    return new File([blob], `${baseName}${ext}`, { type: outMime });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function Avatar({
  path,
  name,
  editable = false,
}: {
  path: string | null;
  name: string;
  editable?: boolean;
}) {
  const session = useSession();
  const client = useQueryClient();
  const avatar = useAvatarUrl(path);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
        file.size > MAX_AVATAR_BYTES
      )
        throw new Error('Chọn ảnh JPEG, PNG hoặc WebP, tối đa 5 MiB.');
      const prepared = await cropAvatarToSquare(file);
      const data = new FormData();
      data.append('file', prepared);
      const uploaded = await usersApi.uploadAvatar(data);
      return { uploaded, blob: prepared };
    },
    onSuccess: ({ uploaded, blob }) => {
      const accountId = session?.accountId;
      if (!accountId) return;
      const nextPath = userMediaPath(uploaded.avatarUrl);
      if (nextPath) {
        client.setQueryData(['users', accountId, 'avatar-blob', nextPath], blob);
      }
      client.setQueryData<PrivateProfile>(['users', accountId, 'me'], (prev) => {
        if (!prev) return prev;
        if (prev.role === 'FARMER') {
          return { ...prev, profile: { ...prev.profile, avatarUrl: uploaded.avatarUrl } };
        }
        if (prev.role === 'TRADER') {
          return { ...prev, profile: { ...prev.profile, avatarUrl: uploaded.avatarUrl } };
        }
        return prev;
      });
      void client.invalidateQueries({ queryKey: ['users', accountId, 'me'] });
      void client.invalidateQueries({ queryKey: ['users', accountId, 'public'] });
    },
  });
  return (
    <div>
      <div className="user-avatar">
        {avatar.url ? (
          <img src={avatar.url} alt={`Ảnh đại diện ${name}`} className="user-avatar-img" />
        ) : (
          name.slice(0, 1)
        )}
      </div>
      {editable && (
        <label className="user-avatar-picker">
          {upload.isPending ? 'Đang tải ảnh…' : 'Đổi ảnh đại diện'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={upload.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
              event.target.value = '';
            }}
          />
          <small>JPEG, PNG, WebP · tối đa 5 MiB</small>
        </label>
      )}
      {(avatar.error || upload.error) && (
        <p role="alert" className="user-alert">
          {upload.error?.message || 'Không tải được ảnh đại diện.'}
        </p>
      )}
    </div>
  );
}

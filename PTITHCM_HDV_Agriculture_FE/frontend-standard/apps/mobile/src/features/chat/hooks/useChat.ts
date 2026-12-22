import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSession } from '@agri/api-client';
import { chatApi, http, refreshAccessToken } from '../../../shared/api/runtime';
import { env } from '../../../shared/config/env';
import { createNativeMultipartImagePart } from '../../../shared/utils/mediaUrl';
import { useSession } from '../../users/hooks/useUsers';

export type NativeImageAsset = {
  uri: string;
  type: string;
  name: string;
  base64?: string | null;
};

export function useConversations() {
  const session = useSession();
  return useInfiniteQuery({
    queryKey: ['chat', session?.accountId, 'rooms'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => chatApi.rooms(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(session?.tokens && session.role !== 'ADMIN'),
    refetchInterval: 15000,
  });
}

export function useUnreadChatCount() {
  const rooms = useConversations();
  const count = (rooms.data?.pages.flatMap((page) => page.data) ?? []).reduce(
    (sum, room) => sum + (room.unreadCount ?? 0),
    0,
  );
  return { count, query: rooms };
}

export function useChatRoom(id: string | undefined) {
  const session = useSession();
  const cache = useQueryClient();
  const [connection, setConnection] = useState('Đang kết nối…');
  const policyRetriesRef = useRef({ roomId: id, count: 0 });
  if (policyRetriesRef.current.roomId !== id) {
    policyRetriesRef.current = { roomId: id, count: 0 };
  }

  const history = useInfiniteQuery({
    queryKey: ['chat', session?.accountId, id, 'history'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => chatApi.history(id!, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(id && session?.tokens),
  });

  const room = useQuery({
    queryKey: ['chat', session?.accountId, id, 'detail'],
    queryFn: ({ signal }) => chatApi.room(id!, signal),
    enabled: Boolean(id && session?.tokens),
  });

  const accessToken = session?.tokens?.accessToken;
  const accountId = session?.accountId;

  useEffect(() => {
    if (!id || !accessToken) return;
    setConnection('Đang kết nối…');
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | undefined;
    let attempt = 0;
    const versions = new Map<string, number>();

    function connect() {
      if (stopped) return;
      const wsBase = env.gatewayUrl.replace(/^http/, 'ws').replace(/\/$/, '');
      socket = new WebSocket(`${wsBase}/ws/chat`);
      socket.onopen = () => {
        socket?.send(JSON.stringify({ type: 'CONNECT', authorization: `Bearer ${accessToken}` }));
      };
      socket.onmessage = (frame) => {
        let event: Record<string, unknown>;
        try {
          event = JSON.parse(String(frame.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (event.type === 'connected') {
          socket?.send(JSON.stringify({ type: 'joinConversation', conversationId: id }));
        }
        if (event.type === 'joinedConversation') {
          attempt = 0;
          policyRetriesRef.current = { roomId: id, count: 0 };
          setConnection('Đã kết nối');
          void cache.invalidateQueries({ queryKey: ['chat', accountId, id] });
          void cache.invalidateQueries({ queryKey: ['chat', accountId, 'rooms'] });
          void cache.invalidateQueries({ queryKey: ['payments', accountId] });
        }
        if (event.type === 'contractUpdated') {
          const key = String(event.contractId);
          const version = Number(event.stateVersion);
          if (!Number.isSafeInteger(version) || version <= (versions.get(key) ?? 0)) return;
          versions.set(key, version);
          void cache.invalidateQueries({ queryKey: ['payments', accountId] });
          void cache.invalidateQueries({ queryKey: ['notifications', accountId] });
          void cache.invalidateQueries({ queryKey: ['listings'] });
          void cache.invalidateQueries({ queryKey: ['listing'] });
          void cache.invalidateQueries({ queryKey: ['offers'] });
        }
        if (
          ['messageSent', 'messageRead', 'unreadCountChanged', 'contractUpdated'].includes(
            String(event.type),
          )
        ) {
          void cache.invalidateQueries({ queryKey: ['chat', accountId] });
        }
        if (event.type === 'error') {
          setConnection(String(event.message));
        }
      };
      socket.onclose = (event) => {
        if (stopped) return;
        if (event.code === 1008) {
          policyRetriesRef.current.count += 1;
          if (policyRetriesRef.current.count > 2) {
            setConnection('Phiên hết hạn hoặc tài khoản không có quyền truy cập phòng này.');
            return;
          }
          setConnection('Đang làm mới kết nối…');
          void refreshAccessToken(accessToken).then((nextToken) => {
            if (stopped) return;
            const latestToken = getSession()?.tokens?.accessToken;
            if (!nextToken) {
              if (!latestToken || latestToken === accessToken) {
                setConnection(
                  'Phiên hết hạn hoặc tài khoản không có quyền. Vui lòng đăng nhập lại.',
                );
              }
              return;
            }
            if (nextToken === accessToken) {
              timer = setTimeout(connect, Math.min(30000, 1000 * 2 ** attempt++));
            }
          });
          return;
        }
        setConnection('Mất kết nối · đang thử lại');
        timer = setTimeout(connect, Math.min(30000, 1000 * 2 ** attempt++));
      };
      socket.onerror = () => {
        socket?.close();
      };
    }

    connect();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }, [id, accountId, accessToken, cache]);

  return { history, room, connection };
}

export function useSendTextMessage(conversationId: string) {
  const session = useSession();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => chatApi.send(conversationId, { messageType: 'TEXT', content }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['chat', session?.accountId] });
    },
  });
}

export function useSendImageMessage(conversationId: string) {
  const session = useSession();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (asset: NativeImageAsset) => {
      const formData = new FormData();
      formData.append('file', createNativeMultipartImagePart(asset));
      const data = await http.request<Record<string, unknown>>(
        `/api/v1/conversations/${encodeURIComponent(conversationId)}/media`,
        { method: 'POST', formData },
      );
      if (!data || typeof data.attachmentUrl !== 'string') {
        throw new Error('Thiếu đường dẫn ảnh từ máy chủ.');
      }
      return chatApi.send(conversationId, {
        messageType: 'IMAGE',
        attachmentUrl: data.attachmentUrl,
      });
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['chat', session?.accountId] });
    },
  });
}

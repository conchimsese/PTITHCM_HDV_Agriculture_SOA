import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { colors, radius, shadows, spacing } from '@agri/design-tokens';
import { chatApi } from '../../../shared/api/runtime';
import { AuthenticatedImage } from '../../../shared/ui/AuthenticatedImage';
import {
  base64ToUint8Array,
  normalizeImageFileName,
  normalizeImageMime,
} from '../../../shared/utils/mediaUrl';
import { useSafeAreaEdges } from '../../../shared/layouts/MobileTabBar';
import {
  Action,
  Banner,
  BrandHeader,
  EmptyState,
  Failure,
  Field,
  Loading,
  PressableCard,
  Screen,
  StatusBadge,
  ui,
} from '../../../shared/ui/Screen';
import { formatDateTime, shortCode } from '../../../shared/utils/formatters';
import { useSession } from '../../users/hooks/useUsers';
import { useCreateContract } from '../../payments/hooks/usePayments';
import {
  useChatRoom,
  useConversations,
  useSendImageMessage,
  useSendTextMessage,
  useUnreadChatCount,
} from '../hooks/useChat';

export function ChatListScreen() {
  const session = useSession();
  const edges = useSafeAreaEdges();
  const { offerId } = useLocalSearchParams<{ offerId?: string }>();
  const rooms = useConversations();
  const [search, setSearch] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  const roomItems = rooms.data?.pages.flatMap((page) => page.data) ?? [];
  const needle = search.trim().toLowerCase();
  const filteredRooms = needle
    ? roomItems.filter(
        (room) =>
          room.offerId.toLowerCase().includes(needle) ||
          room.conversationId.toLowerCase().includes(needle) ||
          shortCode(room.offerId, 4).toLowerCase().includes(needle),
      )
    : roomItems;

  const matchedRoom = offerId ? roomItems.find((item) => item.offerId === offerId) : undefined;

  useEffect(() => {
    if (!offerId || !session?.tokens || session.role === 'ADMIN') return;
    if (matchedRoom) {
      router.replace({
        pathname: '/chat/[conversationId]',
        params: { conversationId: matchedRoom.conversationId },
      });
      return;
    }
    if (!rooms.isPending && !rooms.isFetching && retryCount < 3) {
      const timer = setTimeout(() => {
        setRetryCount((c) => c + 1);
        void rooms.refetch();
      }, 700);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [matchedRoom, offerId, retryCount, rooms, session?.role, session?.tokens]);

  if (!session?.tokens) return <Redirect href="/" />;

  if (session.role === 'ADMIN') {
    return (
      <Screen
        title="Tin nhắn"
        subtitle="Chỉ người tham gia giao dịch mới được xem cuộc trò chuyện."
      >
        <EmptyState
          title="Không áp dụng cho Quản trị viên"
          description="Bạn có thể xem xét hồ sơ tranh chấp tại mục Tranh chấp."
          actionLabel="Mở tranh chấp"
          onAction={() => router.replace('/thanh-toan')}
        />
      </Screen>
    );
  }

  return (
    <SafeAreaView style={ui.screen} edges={edges}>
      <FlatList
        data={filteredRooms}
        keyExtractor={(item) => item.conversationId}
        contentContainerStyle={ui.content}
        showsVerticalScrollIndicator={false}
        refreshing={rooms.isFetching && !rooms.isFetchingNextPage}
        onRefresh={() => void rooms.refetch()}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <BrandHeader
              rightSlot={
                <Action
                  title="Làm mới"
                  secondary
                  compact
                  disabled={rooms.isFetching}
                  onPress={() => void rooms.refetch()}
                />
              }
            />
            <View style={styles.heading}>
              <Text style={ui.title} accessibilityRole="header">
                Tin nhắn
              </Text>
              <Text style={[ui.caption, ui.tabular]}>{roomItems.length} cuộc trò chuyện</Text>
            </View>

            <TextInput
              accessibilityLabel="Tìm cuộc trò chuyện theo mã giao dịch"
              placeholder="Tìm theo mã giao dịch…"
              placeholderTextColor="#6B7D72"
              value={search}
              onChangeText={setSearch}
              style={ui.input}
            />

            {offerId && !matchedRoom && (
              <Banner
                message={`Đang tìm phòng trò chuyện cho giao dịch #${shortCode(offerId, 4)}…`}
                tone="info"
              />
            )}

            {rooms.isPending && <Loading label="Đang tải danh sách trò chuyện…" />}
            {rooms.error && <Failure error={rooms.error} retry={() => void rooms.refetch()} />}
          </View>
        }
        renderItem={({ item, index }) => {
          const unread = item.unreadCount ?? 0;
          return (
            <PressableCard
              index={index}
              accessibilityLabel={`Giao dịch #${shortCode(item.offerId, 4)}${unread > 0 ? `, ${unread} tin nhắn chưa đọc` : ''}`}
              onPress={() =>
                router.push({
                  pathname: '/chat/[conversationId]',
                  params: { conversationId: item.conversationId },
                })
              }
              style={[styles.roomCard, unread > 0 && styles.roomCardUnread]}
            >
              <View style={[styles.roomAvatar, unread > 0 && styles.roomAvatarUnread]}>
                <Text style={styles.roomAvatarText}>{shortCode(item.offerId, 2)}</Text>
              </View>
              <View style={styles.roomBody}>
                <View style={styles.roomTop}>
                  <Text style={styles.roomTitle} numberOfLines={1}>
                    Giao dịch #{shortCode(item.offerId, 4)}
                  </Text>
                  {unread > 0 && (
                    <View style={styles.unreadPill}>
                      <Text style={[styles.unreadPillText, ui.tabular]}>
                        {unread > 99 ? '99+' : unread}
                      </Text>
                    </View>
                  )}
                </View>
                <View style={ui.row}>
                  <StatusBadge
                    label={item.contractId ? 'Đã có hợp đồng' : 'Đang trao đổi'}
                    tone={item.contractId ? 'success' : 'brand'}
                  />
                  <StatusBadge
                    label={item.status === 'ACTIVE' ? 'Mở' : item.status}
                    tone={item.status === 'ACTIVE' ? 'info' : 'neutral'}
                  />
                </View>
              </View>
              <View style={styles.chevronRight} accessibilityElementsHidden />
            </PressableCard>
          );
        }}
        ListEmptyComponent={
          !rooms.isPending && !rooms.error ? (
            <EmptyState
              title={
                roomItems.length > 0 ? 'Không tìm thấy phòng phù hợp' : 'Chưa có cuộc trò chuyện'
              }
              description={
                roomItems.length > 0
                  ? 'Thử xóa từ khóa tìm kiếm để xem tất cả.'
                  : 'Khi báo giá được chấp nhận, phòng trao đổi sẽ tự động mở tại đây.'
              }
              actionLabel={
                roomItems.length > 0
                  ? 'Xóa tìm kiếm'
                  : session.role === 'TRADER'
                    ? 'Khám phá thị trường'
                    : 'Xem báo giá'
              }
              onAction={() => {
                if (roomItems.length > 0) {
                  setSearch('');
                } else {
                  router.replace(session.role === 'TRADER' ? '/thi-truong' : '/bao-gia');
                }
              }}
            />
          ) : undefined
        }
        ListFooterComponent={
          rooms.hasNextPage ? (
            <Action
              title={rooms.isFetchingNextPage ? 'Đang tải thêm…' : 'Xem thêm'}
              secondary
              busy={rooms.isFetchingNextPage}
              onPress={() => void rooms.fetchNextPage()}
            />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

export function ChatRoomScreen() {
  const { conversationId = '' } = useLocalSearchParams<{ conversationId: string }>();
  const session = useSession();
  const { history, room, connection } = useChatRoom(conversationId || undefined);
  const sendText = useSendTextMessage(conversationId);
  const sendImage = useSendImageMessage(conversationId);
  const createContract = useCreateContract();

  const [text, setText] = useState('');
  const [imageError, setImageError] = useState('');
  const [previewImagePath, setPreviewImagePath] = useState<string | null>(null);
  const [draftOpen, setDraftOpen] = useState(false);
  const [totalAmount, setTotalAmount] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [terms, setTerms] = useState('');
  const [contractError, setContractError] = useState('');

  const autoReadRef = useRef(new Set<string>());
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const uniqueMap = new Map(
    (history.data?.pages.flatMap((page) => page.data) ?? []).map((msg) => [msg.messageId, msg]),
  );
  const messages = [...uniqueMap.values()].sort(
    (a, b) =>
      Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.messageId.localeCompare(b.messageId),
  );
  const lastMessageId = messages.at(-1)?.messageId;

  useEffect(() => {
    if (!lastMessageId) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [lastMessageId]);

  useEffect(() => {
    if (!session?.accountId || !conversationId) return;
    for (const msg of history.data?.pages.flatMap((page) => page.data) ?? []) {
      if (
        msg.isRead ||
        msg.senderId === session.accountId ||
        autoReadRef.current.has(msg.messageId)
      ) {
        continue;
      }
      autoReadRef.current.add(msg.messageId);
      void chatApi.read(conversationId, msg.messageId).catch(() => {
        autoReadRef.current.delete(msg.messageId);
      });
    }
  }, [conversationId, history.data, session?.accountId]);

  if (!session?.tokens) return <Redirect href="/" />;

  const isLive = connection === 'Đã kết nối';
  const tradeCode = shortCode(room.data?.offerId ?? conversationId, 4);

  async function pickAndSendImage() {
    setImageError('');
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error('Vui lòng cấp quyền truy cập thư viện ảnh để gửi ảnh.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mime = normalizeImageMime(asset.mimeType, asset.fileName, asset.uri);
      if (!['image/jpeg', 'image/png'].includes(mime)) {
        throw new Error('Chỉ hỗ trợ ảnh JPEG hoặc PNG trong tin nhắn.');
      }
      const byteSize = asset.base64
        ? base64ToUint8Array(asset.base64).byteLength
        : (asset.fileSize ?? 0);
      if (byteSize > 5 * 1024 * 1024) {
        throw new Error('Ảnh tối đa 5 MiB.');
      }
      await sendImage.mutateAsync({
        uri: asset.uri,
        type: mime,
        name: normalizeImageFileName(asset.fileName, mime, 'chat-image'),
        base64: asset.base64,
      });
    } catch (reason) {
      setImageError(reason instanceof Error ? reason.message : 'Không gửi được ảnh.');
    }
  }

  async function submitContract() {
    setContractError('');
    const current = room.data;
    const farmerId = current?.participantIds.find((pid) => pid !== session?.accountId);
    if (!current || !farmerId) {
      setContractError('Không tìm thấy nông dân trong cuộc trò chuyện.');
      return;
    }
    const cleanAmount = totalAmount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(cleanAmount) || Number(cleanAmount) <= 0) {
      setContractError('Nhập tổng giá trị hợp đồng hợp lệ (lớn hơn 0).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate.trim())) {
      setContractError('Ngày giao dự kiến theo định dạng YYYY-MM-DD.');
      return;
    }
    if (!terms.trim()) {
      setContractError('Vui lòng nhập điều khoản giao nhận.');
      return;
    }
    try {
      const created = await createContract.mutateAsync({
        offerId: current.offerId,
        conversationId,
        farmerId,
        totalAmount: cleanAmount,
        deliveryDate: deliveryDate.trim(),
        terms: terms.trim(),
      });
      setDraftOpen(false);
      setTotalAmount('');
      setTerms('');
      router.push({
        pathname: '/thanh-toan/hop-dong/[contractId]',
        params: { contractId: created.contractId },
      });
    } catch (reason) {
      setContractError(reason instanceof Error ? reason.message : 'Không tạo được hợp đồng.');
    }
  }

  return (
    <SafeAreaView style={ui.screen} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={ui.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.roomHeaderBar}>
          <BrandHeader
            backLabel="Tin nhắn"
            onBack={() => (router.canGoBack() ? router.back() : router.replace('/chat'))}
            rightSlot={
              <StatusBadge
                label={isLive ? 'Trực tuyến' : connection}
                tone={isLive ? 'success' : 'warning'}
                dot
              />
            }
          />
          <View style={styles.roomSubHeader}>
            <View style={styles.roomMeta}>
              <Text style={styles.roomHeaderTitle}>Giao dịch #{tradeCode}</Text>
              <Text style={[ui.caption, ui.tabular]}>Mã phòng #{shortCode(conversationId, 4)}</Text>
            </View>
            {room.data?.contractId ? (
              <Action
                title="Xem HĐ"
                compact
                secondary
                onPress={() =>
                  router.push({
                    pathname: '/thanh-toan/hop-dong/[contractId]',
                    params: { contractId: room.data!.contractId! },
                  })
                }
              />
            ) : session.role === 'TRADER' && room.data?.status === 'ACTIVE' ? (
              <Action
                title={draftOpen ? 'Đóng' : 'Soạn HĐ'}
                compact
                onPress={() => setDraftOpen((open) => !open)}
              />
            ) : null}
          </View>
        </View>

        {draftOpen && !room.data?.contractId && session.role === 'TRADER' && (
          <ScrollView style={styles.draftSheet} contentContainerStyle={styles.draftContent}>
            <Text style={ui.sectionTitle}>Soạn hợp đồng mới</Text>
            <Text style={ui.caption}>Cọc mô phỏng 5% sẽ được tạo sau khi nông dân duyệt.</Text>
            <Field
              label="Tổng giá trị (VNĐ)"
              placeholder="50000000"
              keyboardType="decimal-pad"
              numeric
              value={totalAmount}
              onChangeText={setTotalAmount}
              editable={!createContract.isPending}
            />
            <Field
              label="Ngày giao dự kiến (YYYY-MM-DD)"
              placeholder="2026-12-30"
              numeric
              value={deliveryDate}
              onChangeText={setDeliveryDate}
              editable={!createContract.isPending}
            />
            <Field
              label="Điều khoản giao nhận"
              placeholder="Giao tại bến, độ ẩm tiêu chuẩn…"
              multiline
              numberOfLines={3}
              value={terms}
              onChangeText={setTerms}
              editable={!createContract.isPending}
            />
            {contractError ? <Banner message={contractError} tone="error" /> : null}
            <Action
              title={createContract.isPending ? 'Đang gửi…' : 'Gửi hợp đồng vào tin nhắn'}
              busy={createContract.isPending}
              onPress={() => void submitContract()}
            />
          </ScrollView>
        )}

        <ScrollView
          ref={listRef}
          style={ui.flex}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {(room.error || history.error) && (
            <Failure
              error={(room.error ?? history.error)!}
              retry={() => {
                if (room.error) void room.refetch();
                if (history.error) void history.refetch();
              }}
            />
          )}

          {history.hasNextPage && (
            <Action
              title={history.isFetchingNextPage ? 'Đang tải…' : 'Tin nhắn cũ hơn'}
              secondary
              compact
              busy={history.isFetchingNextPage}
              onPress={() => void history.fetchNextPage()}
            />
          )}

          {history.isPending ? (
            <Loading label="Đang tải tin nhắn…" />
          ) : messages.length === 0 ? (
            <EmptyState
              title="Chưa có tin nhắn"
              description="Bắt đầu trao đổi về chất lượng lúa, lịch cân và giao nhận tại đây."
            />
          ) : (
            messages.map((msg) => {
              const mine = msg.senderId === session.accountId;
              return (
                <View
                  key={msg.messageId}
                  style={[styles.bubble, mine ? styles.bubbleMine : styles.bubblePeer]}
                >
                  {msg.messageType === 'CONTRACT' ? (
                    <View style={styles.contractCard}>
                      <Text style={styles.contractTitle}>
                        Hợp đồng mùa vụ{msg.contractId ? ` HĐ-${shortCode(msg.contractId)}` : ''}
                      </Text>
                      <Text style={ui.caption}>
                        Xem điều khoản, trạng thái duyệt và cọc mô phỏng 5%.
                      </Text>
                      <Action
                        title="Xem hợp đồng"
                        compact
                        disabled={!msg.contractId}
                        onPress={() => {
                          if (!msg.contractId) return;
                          router.push({
                            pathname: '/thanh-toan/hop-dong/[contractId]',
                            params: { contractId: msg.contractId },
                          });
                        }}
                      />
                    </View>
                  ) : msg.messageType === 'IMAGE' && msg.attachmentUrl ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Xem ảnh đính kèm"
                      onPress={() => setPreviewImagePath(msg.attachmentUrl!)}
                    >
                      <AuthenticatedImage
                        accessibilityLabel="Hình ảnh đính kèm"
                        path={msg.attachmentUrl}
                        style={styles.chatImage}
                        resizeMode="cover"
                        retryable
                      />
                    </Pressable>
                  ) : (
                    <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>
                      {msg.content}
                    </Text>
                  )}
                  <Text style={[styles.bubbleMeta, mine && styles.bubbleMetaMine, ui.tabular]}>
                    {formatDateTime(msg.createdAt)}
                    {msg.isRead ? ' · Đã đọc' : ''}
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>

        {room.data?.status === 'ACTIVE' ? (
          <View style={styles.composerWrap}>
            {(sendText.error || sendImage.error || imageError) && (
              <Banner
                message={
                  imageError || sendText.error?.message || sendImage.error?.message || 'Lỗi gửi tin'
                }
                tone="error"
              />
            )}
            <View style={styles.composerRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Gửi ảnh"
                disabled={sendImage.isPending || sendText.isPending}
                onPress={() => void pickAndSendImage()}
                style={[
                  styles.attachBtn,
                  (sendImage.isPending || sendText.isPending) && styles.dim,
                ]}
              >
                {sendImage.isPending ? (
                  <ActivityIndicator size="small" color={colors.brand700} />
                ) : (
                  <Text style={styles.attachBtnText}>Ảnh</Text>
                )}
              </Pressable>
              <TextInput
                accessibilityLabel="Nội dung tin nhắn"
                placeholder="Nhắn tin trao đổi…"
                placeholderTextColor="#6B7D72"
                multiline
                maxLength={2000}
                value={text}
                onChangeText={(next) => {
                  if (sendText.error) sendText.reset();
                  setText(next);
                }}
                style={styles.composerInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Gửi tin nhắn"
                disabled={sendText.isPending || sendImage.isPending || !text.trim()}
                onPress={() => {
                  const trimmed = text.trim();
                  if (!trimmed) return;
                  sendText.mutate(trimmed, { onSuccess: () => setText('') });
                }}
                style={[
                  styles.sendBtn,
                  (sendText.isPending || sendImage.isPending || !text.trim()) && styles.dim,
                ]}
              >
                {sendText.isPending ? (
                  <ActivityIndicator size="small" color={colors.card} />
                ) : (
                  <Text style={styles.sendBtnText}>Gửi</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : room.data ? (
          <View style={styles.composerWrap}>
            <Text style={ui.caption}>
              Cuộc trò chuyện đã đóng. Bạn vẫn có thể xem lại lịch sử tin nhắn và hợp đồng.
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <Modal
        visible={Boolean(previewImagePath)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImagePath(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <SafeAreaView style={styles.lightboxSafe} edges={['top', 'bottom', 'left', 'right']}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng xem ảnh"
              onPress={() => setPreviewImagePath(null)}
              style={styles.lightboxCloseBtn}
            >
              <Text style={styles.lightboxCloseText}>Đóng</Text>
            </Pressable>
            {previewImagePath ? (
              <AuthenticatedImage
                accessibilityLabel="Xem phóng to ảnh đính kèm"
                path={previewImagePath}
                style={styles.lightboxImage}
                resizeMode="contain"
                retryable
              />
            ) : null}
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export function ChatEntry() {
  const { count } = useUnreadChatCount();
  return (
    <PressableCard
      accessibilityLabel={`Tin nhắn${count > 0 ? `, ${count} chưa đọc` : ''}`}
      onPress={() => router.push('/chat')}
      style={styles.entryRow}
    >
      <Text style={styles.entryTitle}>Tin nhắn</Text>
      <View style={styles.entryRight}>
        {count > 0 && (
          <View style={styles.unreadPill}>
            <Text style={[styles.unreadPillText, ui.tabular]}>{count > 99 ? '99+' : count}</Text>
          </View>
        )}
        <View style={styles.chevronRight} accessibilityElementsHidden />
      </View>
    </PressableCard>
  );
}

const styles = StyleSheet.create({
  listHeader: { gap: spacing.md, marginBottom: spacing.sm },
  heading: { gap: 4 },
  roomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.subtle,
  },
  roomCardUnread: {
    backgroundColor: '#F2F8F3',
    borderColor: '#C5DFCC',
  },
  roomAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomAvatarUnread: {
    backgroundColor: colors.brandSoft,
    borderColor: colors.brandBorder,
  },
  roomAvatarText: { color: colors.brand900, fontWeight: '700', fontSize: 14 },
  roomBody: { flex: 1, gap: 6 },
  roomTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  roomTitle: { flex: 1, fontSize: 15.5, fontWeight: '700', color: colors.ink },
  unreadPill: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadPillText: { color: colors.card, fontSize: 12, fontWeight: '700' },
  chevronRight: {
    width: 8,
    height: 8,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.muted,
    transform: [{ rotate: '45deg' }],
  },
  roomHeaderBar: {
    paddingHorizontal: spacing.xl - 4,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  roomSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  roomMeta: { flex: 1, gap: 2 },
  roomHeaderTitle: { fontSize: 17, fontWeight: '700', color: colors.brand900 },
  draftSheet: {
    maxHeight: 330,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  draftContent: { padding: spacing.lg, gap: spacing.md },
  messagesContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: spacing.md,
    flexGrow: 1,
  },
  bubble: {
    maxWidth: '84%',
    borderRadius: radius.card,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.brand900,
    borderBottomRightRadius: 4,
  },
  bubblePeer: {
    alignSelf: 'flex-start',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 15, lineHeight: 21, color: colors.ink },
  bubbleTextMine: { color: colors.card },
  bubbleMeta: { fontSize: 11, color: colors.muted },
  bubbleMetaMine: { color: '#D3E6D9' },
  contractCard: {
    backgroundColor: colors.background,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    padding: 12,
    gap: 8,
  },
  contractTitle: { fontSize: 14.5, fontWeight: '700', color: colors.brand900 },
  chatImage: {
    width: 220,
    height: 180,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceSubtle,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 18, 13, 0.92)',
  },
  lightboxSafe: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  lightboxCloseBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.control,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  lightboxCloseText: {
    color: colors.card,
    fontSize: 14,
    fontWeight: '700',
  },
  lightboxImage: {
    flex: 1,
    width: '100%',
  },
  composerWrap: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  attachBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachBtnText: { fontSize: 13, fontWeight: '700', color: colors.brand900 },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.background,
    color: colors.ink,
    fontSize: 15,
  },
  sendBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.control,
    backgroundColor: colors.brand700,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnText: { color: colors.card, fontSize: 14, fontWeight: '700' },
  dim: { opacity: 0.55 },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.control,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  entryTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  entryRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});

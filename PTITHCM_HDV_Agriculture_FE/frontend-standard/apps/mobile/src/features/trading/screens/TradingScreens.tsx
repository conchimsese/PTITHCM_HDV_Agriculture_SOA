import { useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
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
import type { ListingStatus, OfferStatus } from '@agri/contracts';
import {
  base64ToUint8Array,
  normalizeImageFileName,
  normalizeImageMime,
  resolveGatewayMediaUri,
} from '../../../shared/utils/mediaUrl';
import { useSafeAreaEdges } from '../../../shared/layouts/MobileTabBar';
import {
  Action,
  Banner,
  BrandHeader,
  EmptyState,
  Failure,
  Field,
  FilterChip,
  Loading,
  PressableCard,
  Screen,
  StatusBadge,
  ui,
  type BadgeTone,
} from '../../../shared/ui/Screen';
import {
  formatArea,
  formatDateTime,
  formatVND,
  formatYield,
  shortCode,
} from '../../../shared/utils/formatters';
import { useSession } from '../../users/hooks/useUsers';
import { usePlotSeasons, usePlots } from '../../farming/hooks/useFarming';
import {
  uploadListingImageNative,
  useAcceptOffer,
  useCancelOffer,
  useCreateListing,
  useCreateOffer,
  useDeleteListing,
  useListingDetail,
  useListings,
  useOffers,
  useRejectOffer,
  useUpdateListing,
} from '../hooks/useTrading';

const SEED_PRESETS = ['', 'ST25', 'OM18', 'Đài Thơm 8', 'Jasmine 85', 'IR50404'] as const;

const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  OPEN: 'Đang mở',
  LOCKED: 'Đã cọc',
  SOLD: 'Đã bán',
  CANCELLED: 'Đã hủy',
};

const OFFER_STATUS_LABELS: Record<OfferStatus, string> = {
  PENDING: 'Chờ duyệt',
  ACCEPTED: 'Đã chấp nhận',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
};

function listingTone(status: ListingStatus): BadgeTone {
  if (status === 'OPEN') return 'success';
  if (status === 'LOCKED') return 'warning';
  if (status === 'SOLD') return 'info';
  return 'neutral';
}

function offerTone(status: OfferStatus): BadgeTone {
  if (status === 'ACCEPTED') return 'success';
  if (status === 'PENDING') return 'warning';
  if (status === 'REJECTED') return 'danger';
  return 'neutral';
}

function resolveListingImageUri(url: string): string {
  return resolveGatewayMediaUri(url);
}

export function MarketplaceScreen() {
  const session = useSession();
  const edges = useSafeAreaEdges();
  const [page, setPage] = useState(0);
  const [seedType, setSeedType] = useState('');
  const [status, setStatus] = useState<ListingStatus | ''>('OPEN');

  const query = useListings({
    page,
    size: 10,
    status: status || undefined,
    seedType: seedType.trim() || undefined,
  });

  if (!session?.tokens) return <Redirect href="/" />;

  return (
    <SafeAreaView style={ui.screen} edges={edges}>
      <FlatList
        data={query.data?.items ?? []}
        keyExtractor={(item) => item.listingId}
        contentContainerStyle={ui.content}
        showsVerticalScrollIndicator={false}
        refreshing={query.isFetching}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <BrandHeader />
            <View style={styles.heading}>
              <Text style={ui.title} accessibilityRole="header">
                Thị trường lúa
              </Text>
              <Text style={[ui.caption, ui.tabular]}>
                {query.data?.totalElements ?? 0} bài đăng
              </Text>
            </View>
            <TextInput
              accessibilityLabel="Tìm theo giống lúa"
              placeholder="Tìm giống lúa: ST25, OM18…"
              placeholderTextColor="#6B7D72"
              value={seedType}
              onChangeText={(next) => {
                setSeedType(next);
                setPage(0);
              }}
              style={ui.input}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {SEED_PRESETS.map((preset) => (
                <FilterChip
                  key={preset || 'all'}
                  label={preset || 'Tất cả giống'}
                  active={seedType === preset}
                  onPress={() => {
                    setSeedType(preset);
                    setPage(0);
                  }}
                />
              ))}
            </ScrollView>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {(['OPEN', '', 'LOCKED', 'SOLD'] as const).map((st) => (
                <FilterChip
                  key={st || 'all-status'}
                  label={st ? LISTING_STATUS_LABELS[st] : 'Tất cả TT'}
                  active={status === st}
                  onPress={() => {
                    setStatus(st);
                    setPage(0);
                  }}
                />
              ))}
            </ScrollView>
            {query.isPending && <Loading label="Đang tải bảng tin bán lúa…" />}
            {query.error && <Failure error={query.error} retry={() => void query.refetch()} />}
          </View>
        }
        renderItem={({ item, index }) => (
          <PressableCard
            index={index}
            onPress={() =>
              router.push({
                pathname: '/bai-dang/[listingId]',
                params: { listingId: item.listingId },
              })
            }
            style={styles.listingCard}
          >
            {item.images[0] ? (
              <Image
                source={{ uri: resolveListingImageUri(item.images[0]) }}
                style={styles.thumb}
                resizeMode="cover"
              />
            ) : null}
            <View style={styles.listingBody}>
              <View style={ui.rowBetween}>
                <Text style={styles.listingTitle}>{item.seedType}</Text>
                <StatusBadge
                  label={LISTING_STATUS_LABELS[item.status]}
                  tone={listingTone(item.status)}
                />
              </View>
              <Text style={[styles.priceText, ui.tabular]}>{formatVND(item.expectedPrice)}</Text>
              <Text style={[ui.caption, ui.tabular]}>
                {formatYield(item.estimatedYield)} · {formatArea(item.area)}
              </Text>
            </View>
          </PressableCard>
        )}
        ListEmptyComponent={
          !query.isPending && !query.error ? (
            <EmptyState
              title="Chưa có bài đăng phù hợp"
              description="Thử thay đổi bộ lọc giống lúa hoặc trạng thái."
              actionLabel="Xóa bộ lọc"
              onAction={() => {
                setSeedType('');
                setStatus('OPEN');
                setPage(0);
              }}
            />
          ) : undefined
        }
        ListFooterComponent={
          <View style={styles.pagination}>
            <Action
              title="Trước"
              secondary
              compact
              disabled={page === 0 || query.isFetching}
              onPress={() => setPage((p) => Math.max(0, p - 1))}
            />
            <Text style={[ui.caption, ui.tabular]}>
              Trang {page + 1} / {Math.max(1, query.data?.totalPages ?? 0)}
            </Text>
            <Action
              title="Sau"
              secondary
              compact
              disabled={page + 1 >= (query.data?.totalPages ?? 0) || query.isFetching}
              onPress={() => setPage((p) => p + 1)}
            />
          </View>
        }
      />
    </SafeAreaView>
  );
}

export function MyListingsScreen() {
  const session = useSession();
  const edges = useSafeAreaEdges();
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<ListingStatus | ''>('');
  const query = useListings(
    { farmerId: session?.accountId, status: status || undefined, page, size: 10 },
    session?.role === 'FARMER',
  );

  if (!session?.tokens) return <Redirect href="/" />;
  if (session.role !== 'FARMER') return <Redirect href="/thi-truong" />;

  return (
    <SafeAreaView style={ui.screen} edges={edges}>
      <FlatList
        data={query.data?.items ?? []}
        keyExtractor={(item) => item.listingId}
        contentContainerStyle={ui.content}
        showsVerticalScrollIndicator={false}
        refreshing={query.isFetching}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <BrandHeader
              rightSlot={
                <View style={ui.row}>
                  <Action
                    title="Báo giá"
                    secondary
                    compact
                    onPress={() => router.push('/bao-gia')}
                  />
                  <Action
                    title="+ Đăng bán"
                    compact
                    onPress={() => router.push('/bai-dang/tao-moi')}
                  />
                </View>
              }
            />
            <View style={styles.heading}>
              <Text style={ui.title} accessibilityRole="header">
                Bài đăng của tôi
              </Text>
              <Text style={[ui.caption, ui.tabular]}>
                {query.data?.totalElements ?? 0} bài đăng
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {(['', 'OPEN', 'LOCKED', 'SOLD', 'CANCELLED'] as const).map((st) => (
                <FilterChip
                  key={st || 'all'}
                  label={st ? LISTING_STATUS_LABELS[st] : 'Tất cả'}
                  active={status === st}
                  onPress={() => {
                    setStatus(st);
                    setPage(0);
                  }}
                />
              ))}
            </ScrollView>
            {query.isPending && <Loading label="Đang tải bài đăng…" />}
            {query.error && <Failure error={query.error} retry={() => void query.refetch()} />}
          </View>
        }
        renderItem={({ item, index }) => (
          <PressableCard
            index={index}
            onPress={() =>
              router.push({
                pathname: '/bai-dang/[listingId]',
                params: { listingId: item.listingId },
              })
            }
            style={styles.listingCard}
          >
            <View style={styles.listingBody}>
              <View style={ui.rowBetween}>
                <Text style={styles.listingTitle}>{item.seedType}</Text>
                <StatusBadge
                  label={LISTING_STATUS_LABELS[item.status]}
                  tone={listingTone(item.status)}
                />
              </View>
              <Text style={[styles.priceText, ui.tabular]}>{formatVND(item.expectedPrice)}</Text>
              <Text style={[ui.caption, ui.tabular]}>
                {formatYield(item.estimatedYield)} · {formatArea(item.area)}
              </Text>
            </View>
          </PressableCard>
        )}
        ListEmptyComponent={
          !query.isPending && !query.error ? (
            <EmptyState
              title="Chưa có bài đăng bán lúa"
              description="Tạo bài đăng mới từ mùa vụ của bạn để nhận báo giá từ thương lái."
              actionLabel="+ Đăng bán lúa"
              onAction={() => router.push('/bai-dang/tao-moi')}
            />
          ) : undefined
        }
        ListFooterComponent={
          <View style={styles.pagination}>
            <Action
              title="Trước"
              secondary
              compact
              disabled={page === 0 || query.isFetching}
              onPress={() => setPage((p) => Math.max(0, p - 1))}
            />
            <Text style={[ui.caption, ui.tabular]}>
              Trang {page + 1} / {Math.max(1, query.data?.totalPages ?? 0)}
            </Text>
            <Action
              title="Sau"
              secondary
              compact
              disabled={page + 1 >= (query.data?.totalPages ?? 0) || query.isFetching}
              onPress={() => setPage((p) => p + 1)}
            />
          </View>
        }
      />
    </SafeAreaView>
  );
}

export function ListingDetailScreen() {
  const { listingId = '' } = useLocalSearchParams<{ listingId: string }>();
  const session = useSession();
  const detail = useListingDetail(listingId);
  const isOwner = Boolean(session && detail.data && session.accountId === detail.data.farmerId);
  const offers = useOffers({ listingId, size: 20 }, Boolean(listingId && isOwner));
  const createOffer = useCreateOffer();
  const acceptOffer = useAcceptOffer();
  const rejectOffer = useRejectOffer();
  const updateListing = useUpdateListing();
  const deleteListing = useDeleteListing();

  const [offerPrice, setOfferPrice] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editPrice, setEditPrice] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [feedback, setFeedback] = useState('');
  const [errorText, setErrorText] = useState('');

  if (!session?.tokens) return <Redirect href="/" />;

  const listing = detail.data;

  return (
    <Screen
      title="Chi tiết lô lúa"
      backLabel={session.role === 'FARMER' ? 'Bài đăng' : 'Thị trường'}
      onBack={() =>
        router.canGoBack()
          ? router.back()
          : router.replace(session.role === 'FARMER' ? '/bai-dang' : '/thi-truong')
      }
      refreshing={detail.isRefetching}
      onRefresh={() => {
        void detail.refetch();
        if (isOwner) void offers.refetch();
      }}
    >
      {detail.isPending ? (
        <Loading label="Đang tải chi tiết…" />
      ) : detail.error ? (
        <Failure error={detail.error} retry={() => void detail.refetch()} />
      ) : listing ? (
        <>
          <View style={ui.card}>
            {listing.images.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {listing.images.map((img, i) => (
                  <Image
                    key={`${img}-${i}`}
                    source={{ uri: resolveListingImageUri(img) }}
                    style={styles.detailImage}
                    resizeMode="cover"
                  />
                ))}
              </ScrollView>
            )}
            <View style={ui.rowBetween}>
              <Text style={ui.title}>{listing.seedType}</Text>
              <StatusBadge
                label={LISTING_STATUS_LABELS[listing.status]}
                tone={listingTone(listing.status)}
              />
            </View>
            <Text style={[styles.priceLarge, ui.tabular]}>{formatVND(listing.expectedPrice)}</Text>
            <Text style={[ui.subtitle, ui.tabular]}>
              Sản lượng dự kiến: {formatYield(listing.estimatedYield)} · Diện tích:{' '}
              {formatArea(listing.area)}
            </Text>
            {listing.description ? (
              <>
                <View style={ui.divider} />
                <Text style={ui.subtitle}>{listing.description}</Text>
              </>
            ) : null}
          </View>

          {feedback ? <Banner message={feedback} tone="success" /> : null}
          {errorText ? <Banner message={errorText} tone="error" /> : null}

          {session.role === 'TRADER' && listing.status === 'OPEN' && (
            <View style={ui.card}>
              <Text style={ui.sectionTitle}>Gửi báo giá thu mua</Text>
              <Field
                label="Giá đề xuất (VNĐ, để trống = giữ giá mong muốn)"
                placeholder={String(parseFloat(listing.expectedPrice))}
                keyboardType="decimal-pad"
                numeric
                value={offerPrice}
                onChangeText={setOfferPrice}
              />
              <Action
                title={createOffer.isPending ? 'Đang gửi…' : 'Gửi báo giá'}
                busy={createOffer.isPending}
                onPress={() => {
                  setErrorText('');
                  setFeedback('');
                  const trimmed = offerPrice.trim();
                  createOffer.mutate(
                    {
                      listingId: listing.listingId,
                      offeredPrice: trimmed ? trimmed : undefined,
                    },
                    {
                      onSuccess: () => {
                        setOfferPrice('');
                        setFeedback('Đã gửi báo giá thành công. Theo dõi tại mục Báo giá.');
                      },
                      onError: (err) => setErrorText(err.message),
                    },
                  );
                }}
              />
            </View>
          )}

          {isOwner && (
            <>
              <View style={ui.card}>
                <View style={ui.rowBetween}>
                  <Text style={ui.sectionTitle}>Quản lý bài đăng</Text>
                  <Action
                    title={editOpen ? 'Đóng' : 'Sửa'}
                    secondary
                    compact
                    onPress={() => {
                      setEditPrice(String(parseFloat(listing.expectedPrice)));
                      setEditDesc(listing.description ?? '');
                      setEditOpen((open) => !open);
                    }}
                  />
                </View>
                {editOpen && (
                  <>
                    <Field
                      label="Giá mong muốn (VNĐ)"
                      keyboardType="decimal-pad"
                      numeric
                      value={editPrice}
                      onChangeText={setEditPrice}
                    />
                    <Field label="Mô tả" multiline value={editDesc} onChangeText={setEditDesc} />
                    <Action
                      title={updateListing.isPending ? 'Đang lưu…' : 'Lưu cập nhật'}
                      busy={updateListing.isPending}
                      onPress={() => {
                        setErrorText('');
                        setFeedback('');
                        updateListing.mutate(
                          {
                            listingId: listing.listingId,
                            payload: {
                              expectedPrice: editPrice.trim(),
                              description: editDesc.trim() || null,
                            },
                          },
                          {
                            onSuccess: () => {
                              setEditOpen(false);
                              setFeedback('Đã cập nhật bài đăng.');
                            },
                            onError: (err) => setErrorText(err.message),
                          },
                        );
                      }}
                    />
                  </>
                )}
                <Action
                  title="Hủy bài đăng"
                  danger
                  disabled={deleteListing.isPending || listing.status === 'CANCELLED'}
                  onPress={() =>
                    Alert.alert('Hủy bài đăng?', 'Bài đăng sẽ không còn hiển thị cho thương lái.', [
                      { text: 'Giữ lại', style: 'cancel' },
                      {
                        text: 'Hủy bài',
                        style: 'destructive',
                        onPress: () => {
                          deleteListing.mutate(listing.listingId, {
                            onSuccess: () => router.replace('/bai-dang'),
                            onError: (err) => setErrorText(err.message),
                          });
                        },
                      },
                    ])
                  }
                />
              </View>

              <View style={ui.card}>
                <Text style={ui.sectionTitle}>Báo giá nhận được</Text>
                {offers.isPending ? (
                  <Loading label="Đang tải báo giá…" />
                ) : (offers.data?.items.length ?? 0) === 0 ? (
                  <Text style={ui.caption}>Chưa có thương lái nào gửi báo giá.</Text>
                ) : (
                  offers.data!.items.map((offer) => (
                    <View key={offer.offerId} style={styles.offerBox}>
                      <View style={ui.rowBetween}>
                        <Text style={[styles.priceText, ui.tabular]}>
                          {formatVND(offer.offeredPrice)}
                        </Text>
                        <StatusBadge
                          label={OFFER_STATUS_LABELS[offer.status]}
                          tone={offerTone(offer.status)}
                        />
                      </View>
                      <Text style={[ui.caption, ui.tabular]}>
                        #{shortCode(offer.offerId, 4)} · {formatDateTime(offer.createdAt)}
                      </Text>
                      {offer.status === 'PENDING' && (
                        <View style={ui.row}>
                          <Action
                            title="Chấp nhận"
                            compact
                            busy={acceptOffer.isPending}
                            onPress={() => acceptOffer.mutate(offer.offerId)}
                          />
                          <Action
                            title="Từ chối"
                            compact
                            secondary
                            busy={rejectOffer.isPending}
                            onPress={() => rejectOffer.mutate(offer.offerId)}
                          />
                        </View>
                      )}
                      {offer.status === 'ACCEPTED' && (
                        <Action
                          title="Mở tin nhắn"
                          compact
                          onPress={() =>
                            router.push({
                              pathname: '/chat',
                              params: { offerId: offer.offerId },
                            })
                          }
                        />
                      )}
                    </View>
                  ))
                )}
              </View>
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}

export function CreateListingScreen() {
  const session = useSession();
  const params = useLocalSearchParams<{ plotId?: string; cropSeasonId?: string }>();
  const plots = usePlots(session?.role === 'FARMER');
  const [plotId, setPlotId] = useState(params.plotId ?? '');
  const activePlot = plots.data?.items.find((p) => p.plotId === plotId) ?? plots.data?.items[0];
  const seasons = usePlotSeasons(activePlot?.plotId, Boolean(activePlot));
  const [seasonId, setSeasonId] = useState(params.cropSeasonId ?? '');
  const activeSeason =
    seasons.data?.items.find((s) => s.cropSeasonId === seasonId) ?? seasons.data?.items[0];

  const [expectedPrice, setExpectedPrice] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const createListing = useCreateListing();

  if (!session?.tokens) return <Redirect href="/" />;
  if (session.role !== 'FARMER') return <Redirect href="/thi-truong" />;

  async function pickImage() {
    setErrorText('');
    setUploading(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error('Vui lòng cấp quyền truy cập thư viện ảnh để tải ảnh.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mime = normalizeImageMime(asset.mimeType, asset.fileName, asset.uri);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
        throw new Error('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.');
      }
      const byteSize = asset.base64
        ? base64ToUint8Array(asset.base64).byteLength
        : (asset.fileSize ?? 0);
      if (byteSize > 5 * 1024 * 1024) {
        throw new Error('Ảnh tối đa 5 MiB.');
      }
      const urls = await uploadListingImageNative({
        uri: asset.uri,
        type: mime,
        name: normalizeImageFileName(asset.fileName, mime, 'listing'),
        base64: asset.base64,
      });
      setImages((prev) => [...prev, ...urls].slice(0, 5));
    } catch (reason) {
      setErrorText(reason instanceof Error ? reason.message : 'Không tải được ảnh.');
    } finally {
      setUploading(false);
    }
  }

  async function submit() {
    setErrorText('');
    if (!activePlot || !activeSeason) {
      setErrorText('Cần chọn thửa ruộng và mùa vụ trước khi đăng bán.');
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(expectedPrice.trim()) || Number(expectedPrice) <= 0) {
      setErrorText('Nhập giá mong muốn hợp lệ (lớn hơn 0).');
      return;
    }
    if (images.length === 0) {
      setErrorText('Vui lòng tải lên ít nhất 1 hình ảnh lúa.');
      return;
    }
    try {
      const created = await createListing.mutateAsync({
        plotId: activePlot.plotId,
        cropSeasonId: activeSeason.cropSeasonId,
        expectedPrice: expectedPrice.trim(),
        description: description.trim() || undefined,
        images,
      });
      router.replace({
        pathname: '/bai-dang/[listingId]',
        params: { listingId: created.listingId },
      });
    } catch (reason) {
      setErrorText(reason instanceof Error ? reason.message : 'Không tạo được bài đăng.');
    }
  }

  return (
    <Screen
      title="Đăng bán lúa"
      backLabel="Bài đăng"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/bai-dang'))}
    >
      <View style={ui.card}>
        <Text style={ui.label}>Thửa ruộng</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {(plots.data?.items ?? []).map((p) => (
            <FilterChip
              key={p.plotId}
              label={p.name}
              active={p.plotId === activePlot?.plotId}
              onPress={() => {
                setPlotId(p.plotId);
                setSeasonId('');
              }}
            />
          ))}
        </ScrollView>

        <Text style={ui.label}>Mùa vụ</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {(seasons.data?.items ?? []).map((s) => (
            <FilterChip
              key={s.cropSeasonId}
              label={`${s.seasonName} (${s.cropType})`}
              active={s.cropSeasonId === activeSeason?.cropSeasonId}
              onPress={() => setSeasonId(s.cropSeasonId)}
            />
          ))}
        </ScrollView>

        <Field
          label="Giá mong muốn (VNĐ)"
          placeholder="5500000"
          keyboardType="decimal-pad"
          numeric
          value={expectedPrice}
          onChangeText={setExpectedPrice}
        />
        <Field
          label="Mô tả thêm"
          placeholder="Độ ẩm, thời điểm thu hoạch, giao tại ruộng…"
          multiline
          numberOfLines={3}
          value={description}
          onChangeText={setDescription}
        />

        <View style={ui.rowBetween}>
          <Text style={ui.label}>Hình ảnh ({images.length}/5)</Text>
          <Action
            title={uploading ? 'Đang tải…' : '+ Chọn ảnh'}
            secondary
            compact
            busy={uploading}
            disabled={images.length >= 5}
            onPress={() => void pickImage()}
          />
        </View>
        {images.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {images.map((url, idx) => (
              <Image
                key={`${url}-${idx}`}
                source={{ uri: resolveListingImageUri(url) }}
                style={styles.previewImg}
                resizeMode="cover"
              />
            ))}
          </ScrollView>
        )}

        {errorText ? <Banner message={errorText} tone="error" /> : null}
        <Action
          title={createListing.isPending ? 'Đang đăng…' : 'Đăng bài bán lúa'}
          busy={createListing.isPending}
          onPress={() => void submit()}
        />
      </View>
    </Screen>
  );
}

export function OffersScreen() {
  const session = useSession();
  const edges = useSafeAreaEdges();
  const isFarmer = session?.role === 'FARMER';
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<OfferStatus | ''>('');

  const query = useOffers(
    {
      ...(isFarmer ? { farmerId: session?.accountId } : { traderId: session?.accountId }),
      status: status || undefined,
      page,
      size: 10,
    },
    Boolean(session && session.role !== 'ADMIN'),
  );
  const acceptMutation = useAcceptOffer();
  const rejectMutation = useRejectOffer();
  const cancelMutation = useCancelOffer();

  if (!session?.tokens) return <Redirect href="/" />;
  if (session.role === 'ADMIN') return <Redirect href="/tong-quan" />;

  return (
    <SafeAreaView style={ui.screen} edges={edges}>
      <FlatList
        data={query.data?.items ?? []}
        keyExtractor={(item) => item.offerId}
        contentContainerStyle={ui.content}
        showsVerticalScrollIndicator={false}
        refreshing={query.isFetching}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <BrandHeader />
            <View style={styles.heading}>
              <Text style={ui.title} accessibilityRole="header">
                {isFarmer ? 'Báo giá đã nhận' : 'Báo giá của tôi'}
              </Text>
              <Text style={[ui.caption, ui.tabular]}>{query.data?.totalElements ?? 0} báo giá</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {(['', 'PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'] as const).map((st) => (
                <FilterChip
                  key={st || 'all'}
                  label={st ? OFFER_STATUS_LABELS[st] : 'Tất cả'}
                  active={status === st}
                  onPress={() => {
                    setStatus(st);
                    setPage(0);
                  }}
                />
              ))}
            </ScrollView>
            {query.isPending && <Loading label="Đang tải báo giá…" />}
            {query.error && <Failure error={query.error} retry={() => void query.refetch()} />}
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={styles.offerCard} key={`${item.offerId}-${index}`}>
            <View style={ui.rowBetween}>
              <Text style={[styles.priceText, ui.tabular]}>{formatVND(item.offeredPrice)}</Text>
              <StatusBadge label={OFFER_STATUS_LABELS[item.status]} tone={offerTone(item.status)} />
            </View>
            <Text style={[ui.caption, ui.tabular]}>
              Báo giá #{shortCode(item.offerId, 4)} · Lô #{shortCode(item.listingId, 4)} ·{' '}
              {formatDateTime(item.createdAt)}
            </Text>
            <View style={ui.row}>
              <Action
                title="Xem lô lúa"
                compact
                secondary
                onPress={() =>
                  router.push({
                    pathname: '/bai-dang/[listingId]',
                    params: { listingId: item.listingId },
                  })
                }
              />
              {item.status === 'ACCEPTED' && (
                <Action
                  title="Mở tin nhắn"
                  compact
                  onPress={() =>
                    router.push({
                      pathname: '/chat',
                      params: { offerId: item.offerId },
                    })
                  }
                />
              )}
              {isFarmer && item.status === 'PENDING' && (
                <>
                  <Action
                    title="Chấp nhận"
                    compact
                    busy={acceptMutation.isPending}
                    onPress={() => acceptMutation.mutate(item.offerId)}
                  />
                  <Action
                    title="Từ chối"
                    compact
                    secondary
                    busy={rejectMutation.isPending}
                    onPress={() => rejectMutation.mutate(item.offerId)}
                  />
                </>
              )}
              {!isFarmer && item.status === 'PENDING' && (
                <Action
                  title="Hủy"
                  compact
                  danger
                  busy={cancelMutation.isPending}
                  onPress={() => cancelMutation.mutate(item.offerId)}
                />
              )}
            </View>
          </View>
        )}
        ListEmptyComponent={
          !query.isPending && !query.error ? (
            <EmptyState
              title="Chưa có báo giá"
              description={
                isFarmer
                  ? 'Các báo giá từ thương lái sẽ xuất hiện tại đây.'
                  : 'Gửi báo giá từ bảng tin thị trường để bắt đầu thương lượng.'
              }
              actionLabel={isFarmer ? 'Xem bài đăng' : 'Khám phá thị trường'}
              onAction={() => router.replace(isFarmer ? '/bai-dang' : '/thi-truong')}
            />
          ) : undefined
        }
        ListFooterComponent={
          <View style={styles.pagination}>
            <Action
              title="Trước"
              secondary
              compact
              disabled={page === 0 || query.isFetching}
              onPress={() => setPage((p) => Math.max(0, p - 1))}
            />
            <Text style={[ui.caption, ui.tabular]}>
              Trang {page + 1} / {Math.max(1, query.data?.totalPages ?? 0)}
            </Text>
            <Action
              title="Sau"
              secondary
              compact
              disabled={page + 1 >= (query.data?.totalPages ?? 0) || query.isFetching}
              onPress={() => setPage((p) => p + 1)}
            />
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerBlock: { gap: spacing.md, marginBottom: spacing.sm },
  heading: { gap: 4 },
  chipRow: { gap: 8, paddingRight: 8 },
  listingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    ...shadows.subtle,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceSubtle,
  },
  listingBody: { flex: 1, gap: 4 },
  listingTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  priceText: { fontSize: 15.5, fontWeight: '700', color: colors.brand900 },
  priceLarge: { fontSize: 22, fontWeight: '700', color: colors.brand900 },
  detailImage: {
    width: 220,
    height: 150,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceSubtle,
  },
  previewImg: {
    width: 88,
    height: 88,
    borderRadius: radius.control,
    backgroundColor: colors.surfaceSubtle,
  },
  offerBox: {
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: 8,
  },
  offerCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
    ...shadows.subtle,
  },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: spacing.xs,
  },
});

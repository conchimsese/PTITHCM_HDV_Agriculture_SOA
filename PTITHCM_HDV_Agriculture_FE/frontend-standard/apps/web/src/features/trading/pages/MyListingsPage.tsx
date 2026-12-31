import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ListingDTO, ListingStatus } from '@agri/contracts';
import { useSession } from '../../../shared/hooks/useAuth';
import { MotionBanner, MotionModal, MotionTabPill } from '../../../shared/motion/primitives';
import { UiIcon } from '../../../shared/ui/UiIcon';
import { formatArea, formatVND, formatYield } from '../../../shared/utils/formatters';
import { QuickOfferModal } from '../components/QuickOfferModal';
import { useDeleteListing, useListings, useUpdateListing } from '../hooks/useListings';
import './trading.css';

export function MyListingsPage() {
  const session = useSession();
  const [statusFilter, setStatusFilter] = useState<ListingStatus | ''>('');
  const [page, setPage] = useState(0);
  const [editingListing, setEditingListing] = useState<ListingDTO | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingListing, setDeletingListing] = useState<ListingDTO | null>(null);
  const [offerListing, setOfferListing] = useState<ListingDTO | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const updateMutation = useUpdateListing();
  const deleteMutation = useDeleteListing();

  const { data, isLoading, isError, error, refetch, isFetching } = useListings({
    farmerId: session?.accountId,
    status: statusFilter ? statusFilter : undefined,
    page,
    size: 10,
  });

  const totalElements = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 0;

  // Calculate quick totals for summary banner
  const allListings = data?.items ?? [];
  const totalYieldKg = allListings.reduce((sum, item) => sum + item.estimatedYield, 0);
  const openCount = allListings.filter((i) => i.status === 'OPEN').length;

  const statusTabList: { id: ListingStatus | ''; label: string }[] = [
    { id: '', label: 'Tất cả' },
    { id: 'OPEN', label: 'Đang mở' },
    { id: 'LOCKED', label: 'Đã cọc' },
    { id: 'SOLD', label: 'Đã bán' },
    { id: 'CANCELLED', label: 'Đã hủy' },
  ];

  const openEditModal = (listing: ListingDTO) => {
    setEditingListing(listing);
    setEditPrice(String(parseFloat(listing.expectedPrice)));
    setEditDescription(listing.description ?? '');
    setEditError(null);
    setFeedback(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingListing) return;
    const trimmed = editPrice.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed) || parseFloat(trimmed) <= 0) {
      setEditError('Giá mong muốn phải là số dương hợp lệ (VD: 5500000).');
      return;
    }
    const trimmedDesc = editDescription.trim();
    if (trimmedDesc.length > 2000) {
      setEditError('Mô tả tối đa 2000 ký tự.');
      return;
    }
    try {
      await updateMutation.mutateAsync({
        listingId: editingListing.listingId,
        payload: {
          expectedPrice: trimmed,
          description: trimmedDesc.length > 0 ? trimmedDesc : null,
        },
      });
      setFeedback({ type: 'success', message: 'Cập nhật bài đăng thành công.' });
      setEditingListing(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Không thể cập nhật bài đăng.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingListing) return;
    try {
      await deleteMutation.mutateAsync(deletingListing.listingId);
      setFeedback({ type: 'success', message: 'Đã hủy bài đăng thành công.' });
      setDeletingListing(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Không thể hủy bài đăng.',
      });
      setDeletingListing(null);
    }
  };

  return (
    <div className="trading-page my-listings-page">
      {/* Header */}
      <div className="page-header">
        <h1>Bài đăng của tôi</h1>
        <Link to="/bai-dang/tao-moi" className="header-action-btn primary">
          + Đăng bán
        </Link>
      </div>

      {/* Summary Metrics Bar */}
      <div className="farmer-metrics-row">
        <div className="metric-card">
          <span className="metric-icon" aria-hidden="true">
            <UiIcon name="rice" size={22} />
          </span>
          <div className="metric-content">
            <span className="metric-label">Tổng bài đăng</span>
            <span className="metric-value">{totalElements}</span>
          </div>
        </div>
        <div className="metric-card">
          <span className="metric-icon" aria-hidden="true">
            <UiIcon name="scale" size={22} />
          </span>
          <div className="metric-content">
            <span className="metric-label">Tổng sản lượng</span>
            <span className="metric-value">{formatYield(totalYieldKg)}</span>
          </div>
        </div>
        <div className="metric-card">
          <span className="metric-icon" aria-hidden="true">
            <UiIcon name="listings" size={22} />
          </span>
          <div className="metric-content">
            <span className="metric-label">Đang mở nhận báo giá</span>
            <span className="metric-value open">{openCount}</span>
          </div>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="status-tabs-row" role="tablist" aria-label="Bộ lọc trạng thái">
        {statusTabList.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.id}
            className={`status-tab ${statusFilter === tab.id ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter(tab.id);
              setPage(0);
            }}
          >
            {statusFilter === tab.id && (
              <MotionTabPill layoutId="my-listings-status-tab" className="motion-status-pill" />
            )}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content: Loading, Error, Empty, or Table */}
      {isLoading ? (
        <div className="table-skeleton-container" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="table-skeleton-row" />
          ))}
        </div>
      ) : isError ? (
        <div className="error-panel" role="alert">
          <span className="error-icon" aria-hidden="true">
            <UiIcon name="disputes" size={24} />
          </span>
          <h3>Không thể tải danh sách bài đăng</h3>
          <p>{error?.message || 'Có lỗi kết nối máy chủ.'}</p>
          <button type="button" className="retry-btn" onClick={() => void refetch()}>
            Thử lại
          </button>
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="empty-panel">
          <span className="empty-icon" aria-hidden="true">
            <UiIcon name="rice" size={28} />
          </span>
          <h3>Bạn chưa có bài đăng nào {statusFilter ? `ở trạng thái ${statusFilter}` : ''}</h3>
          <p>Đăng bài bán lúa để kết nối với các thương lái gần bạn và nhận báo giá thu mua.</p>
          <Link to="/bai-dang/tao-moi" className="primary-button" style={{ marginTop: '12px' }}>
            + Đăng bài bán lúa ngay
          </Link>
        </div>
      ) : (
        <div className={`table-container ${isFetching ? 'fetching' : ''}`}>
          <table className="listings-table">
            <thead>
              <tr>
                <th>Giống lúa</th>
                <th>Giá mong muốn</th>
                <th>Sản lượng</th>
                <th>Diện tích</th>
                <th>Trạng thái</th>
                <th>Tọa độ</th>
                <th className="align-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => {
                const statusMap: Record<ListingStatus, { label: string; className: string }> = {
                  OPEN: { label: 'Đang mở (OPEN)', className: 'status-open' },
                  LOCKED: { label: 'Đã nhận cọc (LOCKED)', className: 'status-locked' },
                  SOLD: { label: 'Đã bán (SOLD)', className: 'status-sold' },
                  CANCELLED: { label: 'Đã hủy (CANCELLED)', className: 'status-cancelled' },
                };
                const s = statusMap[item.status] || {
                  label: item.status,
                  className: '',
                };

                return (
                  <tr key={item.listingId}>
                    <td data-label="Giống lúa">
                      <div className="table-produce-cell">
                        <span className="rice-cell-icon" aria-hidden="true">
                          <UiIcon name="rice" size={18} />
                        </span>
                        <div>
                          <strong>{item.seedType}</strong>
                        </div>
                      </div>
                    </td>
                    <td className="price-cell" data-label="Giá mong muốn">
                      {formatVND(item.expectedPrice)}
                    </td>
                    <td data-label="Sản lượng">{formatYield(item.estimatedYield)}</td>
                    <td data-label="Diện tích">{formatArea(item.area)}</td>
                    <td data-label="Trạng thái">
                      <span className={`status-pill ${s.className}`}>{s.label}</span>
                    </td>
                    <td className="coords-cell" data-label="Tọa độ">
                      {item.latitude.toFixed(3)}, {item.longitude.toFixed(3)}
                    </td>
                    <td className="align-right" data-label="Thao tác">
                      {(() => {
                        const isOwner =
                          Boolean(session?.accountId) && session?.accountId === item.farmerId;
                        const isFarmerOwner = session?.role === 'FARMER' && isOwner;
                        const isTrader = session?.role === 'TRADER';
                        const isOpen = item.status === 'OPEN';

                        return (
                          <div className="table-actions">
                            <Link to={`/bai-dang/${item.listingId}`} className="table-btn view">
                              Chi tiết
                            </Link>
                            {isFarmerOwner && (
                              <>
                                <Link
                                  to={`/bai-dang/${item.listingId}/bao-gia`}
                                  className="table-btn offers"
                                >
                                  Xem báo giá
                                </Link>
                                <button
                                  type="button"
                                  className="table-btn edit"
                                  disabled={!isOpen}
                                  onClick={() => openEditModal(item)}
                                >
                                  Chỉnh sửa
                                </button>
                                <button
                                  type="button"
                                  className="table-btn delete"
                                  disabled={!isOpen}
                                  onClick={() => {
                                    setFeedback(null);
                                    setDeletingListing(item);
                                  }}
                                >
                                  Xóa
                                </button>
                              </>
                            )}
                            {isTrader && (
                              <button
                                type="button"
                                className="table-btn offers"
                                disabled={!isOpen}
                                onClick={() => setOfferListing(item)}
                              >
                                Gửi báo giá
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {totalPages > 1 && (
            <nav className="pagination-bar" aria-label="Phân trang danh sách bài đăng">
              <button
                type="button"
                className="page-nav-btn"
                disabled={page <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                ← Trang trước
              </button>
              <span className="page-indicator">
                Trang <strong>{page + 1}</strong> / {totalPages}
              </span>
              <button
                type="button"
                className="page-nav-btn"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Trang sau →
              </button>
            </nav>
          )}
        </div>
      )}
      {/* Feedback Banner */}
      <MotionBanner
        show={Boolean(feedback)}
        bannerKey={feedback ? `${feedback.type}-${feedback.message}` : 'none'}
        className={`listing-feedback-banner ${feedback?.type ?? 'success'}`}
        role={feedback?.type === 'error' ? 'alert' : 'status'}
      >
        <span>{feedback?.message}</span>
        <button
          type="button"
          className="feedback-close-btn"
          onClick={() => setFeedback(null)}
          aria-label="Đóng thông báo"
        >
          ✕
        </button>
      </MotionBanner>

      {/* Edit Listing Modal */}
      <MotionModal
        open={Boolean(editingListing)}
        onClose={() => !updateMutation.isPending && setEditingListing(null)}
        backdropClassName="listing-modal-backdrop"
        containerClassName="listing-modal-card"
        ariaLabel="Chỉnh sửa bài đăng"
        closeOnBackdrop={!updateMutation.isPending}
      >
        {editingListing && (
          <>
            <h3>Chỉnh sửa bài đăng ({editingListing.seedType})</h3>
            <p className="listing-modal-sub">
              Thửa ruộng & mùa vụ được giữ nguyên. Bạn có thể cập nhật giá mong muốn.
            </p>
            <form onSubmit={(e) => void handleSaveEdit(e)} className="listing-modal-form">
              <label htmlFor="edit-expected-price">Giá mong muốn (VND)</label>
              <input
                id="edit-expected-price"
                type="number"
                min="1"
                step="any"
                className="form-input"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
                required
              />
              <label htmlFor="edit-description">
                Mô tả chi tiết lô đất &amp; mùa vụ ({editDescription.length}/2000)
              </label>
              <textarea
                id="edit-description"
                rows={4}
                maxLength={2000}
                className="form-input form-textarea"
                placeholder="Ví dụ: Lúa thu hoạch sạch, đường xe tải vào tận ruộng, hỗ trợ cân tại bờ..."
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
              {editError && <p className="listing-modal-error">{editError}</p>}
              <div className="listing-modal-actions">
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() => setEditingListing(null)}
                  disabled={updateMutation.isPending}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </>
        )}
      </MotionModal>

      {/* Delete Confirmation Modal */}
      <MotionModal
        open={Boolean(deletingListing)}
        onClose={() => !deleteMutation.isPending && setDeletingListing(null)}
        backdropClassName="listing-modal-backdrop"
        containerClassName="listing-modal-card"
        ariaLabel="Xác nhận xóa bài đăng"
        closeOnBackdrop={!deleteMutation.isPending}
      >
        {deletingListing && (
          <>
            <h3>Xác nhận hủy bài đăng</h3>
            <p className="listing-modal-sub">
              Bạn có chắc chắn muốn hủy bài đăng <strong>{deletingListing.seedType}</strong> (
              {formatVND(deletingListing.expectedPrice)})? Các báo giá đang chờ sẽ bị hủy và bạn có
              thể đăng lại cho thửa ruộng & mùa vụ này sau khi hủy.
            </p>
            <div className="listing-modal-actions">
              <button
                type="button"
                className="cancel-btn"
                onClick={() => setDeletingListing(null)}
                disabled={deleteMutation.isPending}
              >
                Quay lại
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? 'Đang xóa...' : 'Xác nhận hủy'}
              </button>
            </div>
          </>
        )}
      </MotionModal>
      {/* Quick Offer Modal for Trader */}
      <QuickOfferModal
        listing={offerListing}
        isOpen={Boolean(offerListing)}
        onClose={() => setOfferListing(null)}
      />
    </div>
  );
}

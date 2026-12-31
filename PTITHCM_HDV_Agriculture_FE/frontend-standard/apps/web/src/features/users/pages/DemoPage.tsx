import { AdminDashboard } from '../../admin/AdminDashboard';
import { useListings } from '../../trading/hooks/useListings';
import { useOffers } from '../../trading/hooks/useOffers';
import { formatArea, formatVND, formatYield } from '../../../shared/utils/formatters';
import { UiIcon } from '../../../shared/ui/UiIcon';
import { getRiceArtwork } from '../../trading/utils/riceArtwork';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { load, selectedPlot, selectedPlotKey } from '../../farming/demo';
import {
  seasonStatusLabels,
  usePlotSeasons,
  usePlots,
  useSeasonReport,
  workTypeLabels,
} from '../../farming/api/farmingApi';
import { useSession } from '../../../shared/hooks/useAuth';
import './dashboard.css';
export function DashboardPage() {
  const session = useSession();
  if (!session) return null;
  if (session.role === 'FARMER') {
    return session.isDemo ? (
      <DemoFarmerDashboard />
    ) : (
      <LiveFarmerDashboard accountId={session.accountId} />
    );
  }
  return session.role === 'TRADER' ? (
    <TraderDashboard accountId={session.accountId} demo={Boolean(session.isDemo)} />
  ) : (
    <AdminDashboard demo={Boolean(session.isDemo)} />
  );
}

function TraderDashboard({ accountId, demo }: { accountId: string; demo: boolean }) {
  const listings = useListings({ status: 'OPEN', size: 3 });
  const offers = useOffers({ traderId: accountId, size: 3 });
  return (
    <div className="season-dashboard">
      <div className="season-dashboard-main">
        <header>
          <h1>Tìm nguồn lúa</h1>
        </header>
        <section className="dash-card season-hero">
          <div className="season-hero-grid">
            <div>
              <h2>Bảng tin bán lúa</h2>
              <div className="season-links">
                <Link className="season-primary" to="/thi-truong">
                  Tìm nguồn lúa
                </Link>
                <Link className="season-secondary" to="/bao-gia">
                  Báo giá của tôi
                </Link>
              </div>
            </div>
            <figure className="season-hero-art">
              <img src={getRiceArtwork('ST25').src} alt="" />
            </figure>
          </div>
        </section>
        <section className="dash-card">
          <h2>Nguồn lúa đang mở</h2>
          {listings.isPending && <p role="status">Đang tải nguồn lúa…</p>}
          {listings.isError && (
            <p role="alert">
              Chưa tải được nguồn lúa.{' '}
              <button onClick={() => void listings.refetch()}>Thử lại</button>
            </p>
          )}
          {listings.data?.items.length === 0 && <p>Chưa có bài đăng mở nhận báo giá.</p>}
          {listings.data?.items.map((listing) => (
            <article className="dashboard-row" key={listing.listingId}>
              <UiIcon name="listings" />
              <div>
                <Link to={'/bai-dang/' + listing.listingId}>{listing.seedType}</Link>
                <small className="tabular-nums">
                  {formatYield(listing.estimatedYield)} · {formatVND(listing.expectedPrice)}
                </small>
              </div>
            </article>
          ))}
        </section>
        <div className="kpi-grid">
          <section className="dash-card kpi-card">
            <small>Nguồn mở hiện tại</small>
            <strong className="kpi-value">{listings.data?.totalElements ?? 0} bài</strong>
            <Link className="dash-link-btn" to="/thi-truong">
              Khám phá thị trường
            </Link>
          </section>
          <section className="dash-card kpi-card">
            <small>Báo giá đã gửi</small>
            <strong className="kpi-value">{offers.data?.totalElements ?? 0} báo giá</strong>
            <Link className="dash-link-btn" to="/bao-gia">
              Xem báo giá
            </Link>
          </section>
        </div>
      </div>
      <aside className="season-dashboard-aside" aria-label="Hoạt động thu mua">
        <section className="dash-card aside-card">
          <h2>Tóm tắt thu mua</h2>
          <div className="aside-summary-grid">
            <div>
              <small>Nguồn lúa mở</small>
              <strong className="tabular-nums">{listings.data?.totalElements ?? 0}</strong>
            </div>
            <div>
              <small>Báo giá của tôi</small>
              <strong className="tabular-nums">{offers.data?.totalElements ?? 0}</strong>
            </div>
          </div>
          {!demo && (
            <Link className="dash-link-btn" to="/payments">
              Hợp đồng &amp; cọc
            </Link>
          )}
        </section>
      </aside>
    </div>
  );
}

const farmingActions = [
  { to: '/ruong-vu', label: 'Ruộng & mùa vụ', icon: 'plots' },
  { to: '/nhat-ky', label: 'Nhật ký canh tác', icon: 'journal' },
  { to: '/chi-phi', label: 'Chi phí & báo cáo', icon: 'costs' },
  { to: '/bai-dang/tao-moi', label: 'Đăng bán lúa', icon: 'listings' },
];

function LiveFarmerDashboard({ accountId }: { accountId: string }) {
  const [selectedPlotId, setSelectedPlotId] = useState(
    () => sessionStorage.getItem(selectedPlotKey) ?? '',
  );
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const plots = usePlots(accountId, true);
  const plot =
    plots.data?.items.find((item) => item.plotId === selectedPlotId) ?? plots.data?.items[0];
  const seasons = usePlotSeasons(accountId, plot?.plotId, Boolean(plot));
  const season =
    seasons.data?.items.find((item) => item.cropSeasonId === selectedSeasonId) ??
    seasons.data?.items[0];
  const report = useSeasonReport(accountId, season?.cropSeasonId, Boolean(season));
  const myListings = useListings({ farmerId: accountId, page: 0, size: 50 });

  const recentLogs = [...(report.data?.farmingLogs ?? [])]
    .sort((a, b) => b.workDate.localeCompare(a.workDate))
    .slice(0, 3);
  const listingItems = myListings.data?.items ?? [];
  const openListingsCount = listingItems.filter((item) => item.status === 'OPEN').length;
  const lockedListingsCount = listingItems.filter((item) => item.status === 'LOCKED').length;
  const soldListingsCount = listingItems.filter((item) => item.status === 'SOLD').length;
  const isEmptyState = !plots.isPending && !plots.isError && !plot;

  return (
    <div className={isEmptyState ? 'season-dashboard season-dashboard--solo' : 'season-dashboard'}>
      <div className="season-dashboard-main">
        <header>
          <h1>Tổng quan</h1>
        </header>

        <section className="dash-card season-hero">
          <div className="season-hero-grid">
            <div>
              <p className="season-chip">
                <UiIcon name="rice" size={14} />
                {season?.status
                  ? (seasonStatusLabels[season.status] ?? season.status)
                  : isEmptyState
                    ? 'Bắt đầu'
                    : 'Mùa vụ của bạn'}
              </p>
              {plots.isPending ? (
                <h2>Đang tải thông tin ruộng &amp; mùa vụ…</h2>
              ) : plots.isError ? (
                <>
                  <h2>Chưa tải được dữ liệu ruộng &amp; mùa vụ</h2>
                  <p>{plots.error.message}</p>
                  <div className="season-links">
                    <button
                      type="button"
                      className="season-primary"
                      onClick={() => void plots.refetch()}
                    >
                      Thử lại
                    </button>
                  </div>
                </>
              ) : !plot ? (
                <>
                  <h2>Bạn chưa có thửa ruộng nào</h2>
                  <p>
                    Tạo thửa ruộng đầu tiên để bắt đầu quản lý mùa vụ, ghi nhật ký canh tác và đăng
                    bán lúa.
                  </p>
                  <div className="season-links">
                    <Link className="season-primary" to="/ruong-vu">
                      + Thêm thửa ruộng
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <h2>{[season?.seasonName || 'Chưa có mùa vụ', plot.name].join(' · ')}</h2>
                  <p className="tabular-nums">
                    {[
                      season?.cropType ? `Giống ${season.cropType}` : null,
                      plot.area ? formatArea(Number(plot.area)) : null,
                      plot.location,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <div className="season-links">
                    <Link className="season-primary" to="/ruong-vu">
                      {season ? 'Ruộng & mùa vụ' : '+ Tạo mùa vụ đầu tiên'}
                    </Link>
                    <Link
                      className="season-secondary"
                      to={
                        season
                          ? '/bai-dang/tao-moi?' +
                            new URLSearchParams({
                              plotId: plot.plotId,
                              cropSeasonId: season.cropSeasonId,
                            })
                          : '/nhat-ky'
                      }
                    >
                      {season ? 'Đăng bán lúa' : 'Ghi nhật ký'}
                    </Link>
                  </div>
                </>
              )}
            </div>
            <figure className="season-hero-art">
              <img
                src={getRiceArtwork(season?.cropType || 'ST25').src}
                alt={getRiceArtwork(season?.cropType || 'ST25').label}
              />
            </figure>
          </div>
        </section>

        {isEmptyState ? (
          <section className="dash-card">
            <h2>Lộ trình bắt đầu nhanh</h2>
            <div className="onboarding-steps">
              <Link className="onboarding-step" to="/ruong-vu">
                <span className="onboarding-step-num">1</span>
                <div>
                  <strong>Thêm thửa ruộng</strong>
                  <small>Khai báo diện tích, vị trí để theo dõi từng lô đất.</small>
                </div>
              </Link>
              <div className="onboarding-step onboarding-step--muted">
                <span className="onboarding-step-num">2</span>
                <div>
                  <strong>Tạo mùa vụ</strong>
                  <small>Chọn giống lúa, ngày bắt đầu và sản lượng dự kiến.</small>
                </div>
              </div>
              <div className="onboarding-step onboarding-step--muted">
                <span className="onboarding-step-num">3</span>
                <div>
                  <strong>Ghi nhật ký &amp; đăng bán</strong>
                  <small>Cập nhật công việc, chi phí và kết nối thương lái thu mua.</small>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <>
            <section className="dash-card">
              <h2>Thao tác nhanh</h2>
              <div className="season-actions">
                {farmingActions.map(({ to, label, icon }) => (
                  <Link key={to} to={to}>
                    <UiIcon name={icon} />
                    {label}
                  </Link>
                ))}
              </div>
            </section>

            <div className="kpi-grid">
              <section className="dash-card kpi-card">
                <small>Chi phí mùa vụ</small>
                <strong className="kpi-value">
                  {report.data ? formatVND(Number(report.data.summary.totalCost || 0)) : '—'}
                </strong>
                <Link className="dash-link-btn" to="/chi-phi">
                  Xem chi phí
                </Link>
              </section>
              <section className="dash-card kpi-card">
                <small>Đang mở bán</small>
                <strong className="kpi-value">
                  {myListings.data
                    ? `${openListingsCount} / ${myListings.data.totalElements} bài`
                    : '—'}
                </strong>
                <Link className="dash-link-btn" to="/bai-dang">
                  Bài đăng của tôi
                </Link>
              </section>
            </div>

            <section className="dash-card">
              <h2>Nhật ký canh tác gần đây</h2>
              {report.isFetching && <p role="status">Đang tải nhật ký mùa vụ…</p>}
              {report.isError && (
                <p role="alert">
                  Chưa tải được báo cáo mùa vụ.{' '}
                  <button type="button" onClick={() => void report.refetch()}>
                    Thử lại
                  </button>
                </p>
              )}
              {recentLogs.length > 0 ? (
                <div className="season-timeline">
                  {recentLogs.map((item) => (
                    <article key={item.logId}>
                      <strong>
                        {item.description || workTypeLabels[item.workType] || item.workType}
                      </strong>
                      <small className="tabular-nums">
                        {item.workDate} · {workTypeLabels[item.workType] ?? item.workType} ·{' '}
                        {plot?.name}
                      </small>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="dash-empty-text">
                  {season
                    ? 'Chưa có nhật ký canh tác nào cho mùa vụ này.'
                    : 'Chọn hoặc tạo mùa vụ để bắt đầu ghi nhật ký.'}
                </p>
              )}
              <Link className="dash-link-btn" to="/nhat-ky">
                Xem và ghi nhật ký
              </Link>
            </section>
          </>
        )}
      </div>

      {!isEmptyState && (
        <aside className="season-dashboard-aside" aria-label="Thông tin mùa vụ">
          <section className="dash-card aside-card">
            <h2>Ruộng đang theo dõi</h2>
            {plots.data && plots.data.items.length > 0 ? (
              <div className="aside-fields">
                <label className="season-switch">
                  Chọn thửa ruộng
                  <select
                    value={plot?.plotId ?? ''}
                    onChange={(event) => {
                      sessionStorage.setItem(selectedPlotKey, event.target.value);
                      setSelectedPlotId(event.target.value);
                      setSelectedSeasonId('');
                    }}
                  >
                    {plots.data.items.map((item) => (
                      <option key={item.plotId} value={item.plotId}>
                        {item.name} · {item.location}
                      </option>
                    ))}
                  </select>
                </label>
                {seasons.data && seasons.data.items.length > 0 && (
                  <label className="season-switch">
                    Mùa vụ
                    <select
                      value={season?.cropSeasonId ?? ''}
                      onChange={(event) => setSelectedSeasonId(event.target.value)}
                    >
                      {seasons.data.items.map((item) => (
                        <option key={item.cropSeasonId} value={item.cropSeasonId}>
                          {item.seasonName} ({item.cropType})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            ) : (
              <p className="dash-empty-text">Bạn chưa có thửa ruộng nào.</p>
            )}
            {report.data && (
              <div className="season-stats-row">
                <div>
                  <small>Tổng chi phí</small>
                  <strong className="tabular-nums">
                    {formatVND(Number(report.data.summary.totalCost || 0))}
                  </strong>
                </div>
                {season?.expectedYield != null && (
                  <div>
                    <small>Dự kiến thu</small>
                    <strong className="tabular-nums">
                      {formatYield(Number(season.expectedYield))}
                    </strong>
                  </div>
                )}
              </div>
            )}
            <Link className="dash-link-btn" to="/ruong-vu">
              Ruộng &amp; mùa vụ
            </Link>
          </section>

          <section className="dash-card aside-card">
            <h2>Tóm tắt bài đăng</h2>
            {myListings.isPending ? (
              <p role="status" className="dash-empty-text">
                Đang tải tóm tắt…
              </p>
            ) : (
              <div className="aside-summary-grid">
                <div>
                  <small>Tổng cộng</small>
                  <strong className="tabular-nums">{myListings.data?.totalElements ?? 0}</strong>
                </div>
                <div>
                  <small>Đang mở</small>
                  <strong className="tabular-nums">{openListingsCount}</strong>
                </div>
                <div>
                  <small>Đã nhận cọc</small>
                  <strong className="tabular-nums">{lockedListingsCount}</strong>
                </div>
                <div>
                  <small>Đã bán</small>
                  <strong className="tabular-nums">{soldListingsCount}</strong>
                </div>
              </div>
            )}
            <Link className="dash-link-btn" to="/bai-dang">
              Quản lý bài đăng
            </Link>
          </section>
        </aside>
      )}
    </div>
  );
}

function DemoFarmerDashboard() {
  const [data] = useState(() => load());
  const [plotId, setPlotId] = useState(() => selectedPlot(data)?.id);
  const plot = data.plots.find((item) => item.id === plotId);
  const logs = data.journal
    .filter((item) => item.plotId === plotId && item.season === plot?.season)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  const totalDemoCost = data.costs
    .filter((item) => item.plotId === plotId && item.season === plot?.season)
    .reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const heroArt = getRiceArtwork(plot?.crop || 'ST25');
  return (
    <div className="season-dashboard">
      <div className="season-dashboard-main">
        <header>
          <div className="dash-title-row">
            <h1>Tổng quan</h1>
            <span className="dash-mode-badge">Demo</span>
          </div>
        </header>

        <section className="dash-card season-hero">
          <div className="season-hero-grid">
            <div>
              <p className="season-chip">
                <UiIcon name="rice" size={14} /> Mùa vụ minh họa
              </p>
              <h2>
                {plot ? [plot.season || 'Chưa có mùa vụ', plot.name].join(' · ') : 'Ruộng & mùa vụ'}
              </h2>
              {plot && (
                <p className="tabular-nums">{[plot.crop, plot.area].filter(Boolean).join(' · ')}</p>
              )}
              <div className="season-links">
                <Link className="season-primary" to="/ruong-vu">
                  Xem mùa vụ
                </Link>
                <Link className="season-secondary" to="/nhat-ky">
                  Ghi nhật ký
                </Link>
              </div>
            </div>
            <figure className="season-hero-art">
              <img src={heroArt.src} alt={heroArt.label} />
            </figure>
          </div>
        </section>

        <section className="dash-card">
          <h2>Thao tác nhanh</h2>
          <div className="season-actions">
            {farmingActions.map(({ to, label, icon }) => (
              <Link key={to} to={to}>
                <UiIcon name={icon} />
                {label}
              </Link>
            ))}
          </div>
        </section>

        <div className="kpi-grid">
          <section className="dash-card kpi-card">
            <small>Chi phí minh họa</small>
            <strong className="kpi-value">{formatVND(totalDemoCost)}</strong>
            <Link className="dash-link-btn" to="/chi-phi">
              Xem chi phí
            </Link>
          </section>
          <section className="dash-card kpi-card">
            <small>Nhật ký</small>
            <strong className="kpi-value">{logs.length} mục</strong>
            <Link className="dash-link-btn" to="/nhat-ky">
              Xem nhật ký
            </Link>
          </section>
        </div>

        <section className="dash-card">
          <h2>Nhật ký canh tác gần đây</h2>
          {logs.length ? (
            <div className="season-timeline">
              {logs.map((item) => (
                <article key={item.id}>
                  <strong>{item.detail}</strong>
                  <small className="tabular-nums">
                    {item.date} · {plot?.name}
                  </small>
                </article>
              ))}
            </div>
          ) : (
            <p className="dash-empty-text">Chưa có công việc nào cho mùa vụ này.</p>
          )}
          <Link className="dash-link-btn" to="/nhat-ky">
            Xem và ghi nhật ký
          </Link>
        </section>
      </div>

      <aside className="season-dashboard-aside" aria-label="Thông tin mùa vụ">
        <section className="dash-card aside-card">
          <h2>Ruộng đang theo dõi</h2>
          <label className="season-switch">
            Ruộng đang chọn
            <select
              value={plotId}
              onChange={(event) => {
                sessionStorage.setItem(selectedPlotKey, event.target.value);
                setPlotId(event.target.value);
              }}
            >
              {data.plots.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.area}
                </option>
              ))}
            </select>
          </label>
          <p className="dash-empty-text">{plot?.season || 'Chọn ruộng để xem mùa vụ.'}</p>
          <Link className="dash-link-btn" to="/ruong-vu">
            Ruộng &amp; mùa vụ
          </Link>
        </section>
        <section className="dash-card aside-card">
          <h2>Tóm tắt minh họa</h2>
          <div className="aside-summary-grid">
            <div>
              <small>Số thửa ruộng</small>
              <strong className="tabular-nums">{data.plots.length}</strong>
            </div>
            <div>
              <small>Ghi chép</small>
              <strong className="tabular-nums">{logs.length}</strong>
            </div>
          </div>
          <Link className="dash-link-btn" to="/bai-dang">
            Bài đăng của tôi
          </Link>
        </section>
      </aside>
    </div>
  );
}

import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { selectedPlotKey } from '../demo';
import {
  seasonStatusLabels,
  usePlotSeasons,
  usePlots,
  useSaveFarming,
  useSeasonReport,
  workTypeLabels,
  type LivePlot,
} from '../api/farmingApi';
import { formatArea, formatYield } from '../../../shared/utils/formatters';
import './farming.css';

type Page = 'plots' | 'journal' | 'costs';

const COST_CATEGORY_PRESETS = [
  'Phân bón',
  'Thuốc BVTV',
  'Lúa giống',
  'Công làm / Cắt gặt',
  'Bơm nước',
] as const;

export function LiveFarmingPage({ page, accountId }: { page: Page; accountId: string }) {
  const [plotId, selectPlot] = useState(() => sessionStorage.getItem(selectedPlotKey) ?? '');
  const [seasonDialogOpen, setSeasonDialogOpen] = useState(false);
  const seasonDialog = useRef<HTMLDialogElement>(null);
  const [plotAction, setPlotAction] = useState<{
    mode: 'details' | 'edit' | 'hide';
    plot: LivePlot;
  } | null>(null);
  const [openPlotMenuId, setOpenPlotMenuId] = useState<string | null>(null);
  const plotActionDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = seasonDialog.current;
    if (!seasonDialogOpen || !element) return;
    element.showModal();
    return () => element.close();
  }, [seasonDialogOpen]);
  useEffect(() => {
    const element = plotActionDialog.current;
    if (!plotAction || !element) return;
    element.showModal();
    return () => element.close();
  }, [plotAction]);

  const [seasonId, selectSeason] = useState('');
  const [addingPlot, setAddingPlot] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [costCategory, setCostCategory] = useState('');

  useEffect(() => {
    setSuccessMsg('');
    setCostCategory('');
  }, [page]);

  const plots = usePlots(accountId, true);
  const plot = plots.data?.items.find((item) => item.plotId === plotId) ?? plots.data?.items[0];
  const seasons = usePlotSeasons(accountId, plot?.plotId, Boolean(plot));
  const season =
    seasons.data?.items.find((item) => item.cropSeasonId === seasonId) ?? seasons.data?.items[0];
  const report = useSeasonReport(
    accountId,
    season?.cropSeasonId,
    Boolean(season && page !== 'plots'),
  );
  const save = useSaveFarming(accountId);

  const title =
    page === 'plots'
      ? 'Ruộng và mùa vụ'
      : page === 'journal'
        ? 'Nhật ký canh tác'
        : 'Chi phí canh tác';
  const subtitle =
    page === 'plots'
      ? 'Quản lý thửa ruộng, thông số tọa độ và các mùa vụ sản xuất thực tế.'
      : page === 'journal'
        ? 'Theo dõi các đợt làm đất, gieo sạ, bón phân và thu hoạch theo từng mùa vụ.'
        : 'Ghi nhận chi phí vật tư, nhân công và xem tổng chi theo mùa vụ.';

  const seasonPath = '/api/v1/crop-seasons/' + season?.cropSeasonId;
  const errors = [plots.error, seasons.error, report.error, save.error].filter(Boolean);
  const todayIso = new Date().toISOString().slice(0, 10);

  function showPlotAction(mode: 'details' | 'edit' | 'hide', item: LivePlot) {
    save.reset();
    setOpenPlotMenuId(null);
    setPlotAction({ mode, plot: item });
  }

  async function hidePlot(item: LivePlot) {
    try {
      await save.mutateAsync({
        path: '/api/v1/plots/' + encodeURIComponent(item.plotId) + '/visibility',
        method: 'PATCH',
        body: { isVisible: false },
      });
      if (item.plotId === plotId) {
        const nextPlot = plots.data?.items.find((visiblePlot) => visiblePlot.plotId !== item.plotId);
        if (nextPlot) {
          sessionStorage.setItem(selectedPlotKey, nextPlot.plotId);
          selectPlot(nextPlot.plotId);
        } else {
          sessionStorage.removeItem(selectedPlotKey);
          selectPlot('');
        }
        selectSeason('');
      }
      setSuccessMsg(`Đã ẩn ruộng "${item.name}". Dữ liệu ruộng không bị xóa.`);
      setPlotAction(null);
    } catch {
      // The mutation error is shown in the confirmation dialog.
    }
  }

  return (
    <div className="farm-page">
      <header className="farm-heading">
        <div>
          <p className="farm-kicker">SỔ TAY CANH TÁC</p>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {plot && season && (
          <Link
            className="farm-primary-link"
            to={
              '/bai-dang/tao-moi?' +
              new URLSearchParams({ plotId: plot.plotId, cropSeasonId: season.cropSeasonId })
            }
          >
            Đăng bán lúa từ mùa vụ này →
          </Link>
        )}
        {page === 'plots' && (
          <button
            type="button"
            className="farm-primary"
            aria-expanded={addingPlot}
            aria-controls="new-plot-form"
            onClick={() => setAddingPlot((open) => !open)}
          >
            {addingPlot ? 'Đóng biểu mẫu' : '+ Thêm ruộng'}
          </button>
        )}
      </header>
      <div id="new-plot-form" hidden={page !== 'plots' || !addingPlot}>
        {page === 'plots' && addingPlot && (
          <FarmingForm
            title="Thêm thửa ruộng mới"
            defaultOpen
            busy={save.isPending}
            submit={async (fields) => {
              await save.mutateAsync({
                path: '/api/v1/plots',
                body: {
                  name: String(fields.name ?? '').trim(),
                  area: Number(fields.area),
                  location: String(fields.location ?? '').trim(),
                  description: String(fields.description ?? '').trim() || null,
                  latitude: Number(fields.latitude),
                  longitude: Number(fields.longitude),
                },
              });
              setSuccessMsg('Đã thêm thửa ruộng mới.');
              setAddingPlot(false);
            }}
          >
            <label>
              Tên ruộng
              <input name="name" required maxLength={100} placeholder="Ví dụ: Ruộng Gò Công Đông" />
            </label>
            <div className="farm-form-row">
              <label>
                Diện tích (m²)
                <input
                  name="area"
                  required
                  type="number"
                  min="0.01"
                  step="any"
                  placeholder="5000"
                />
              </label>
              <label>
                Địa điểm
                <input
                  name="location"
                  required
                  maxLength={255}
                  placeholder="Xã Tân Trung, Tiền Giang"
                />
              </label>
            </div>
            <label>
              Mô tả
              <textarea
                name="description"
                maxLength={1000}
                rows={3}
                placeholder="Mô tả thêm về thửa ruộng (không bắt buộc)"
              />
            </label>
            <div className="farm-form-row">
              <label>
                Vĩ độ
                <input
                  name="latitude"
                  required
                  type="number"
                  min="-90"
                  max="90"
                  step="any"
                  defaultValue="10.36"
                />
              </label>
              <label>
                Kinh độ
                <input
                  name="longitude"
                  required
                  type="number"
                  min="-180"
                  max="180"
                  step="any"
                  defaultValue="106.67"
                />
              </label>
            </div>
          </FarmingForm>
        )}
      </div>

      {successMsg && (
        <p className="farm-success" role="status">
          {successMsg}
        </p>
      )}
      {errors.map((error, index) => (
        <p className="farm-error" key={index} role="alert">
          {error?.message}
        </p>
      ))}
      {plots.isPending && <p role="status">Đang tải danh sách thửa ruộng…</p>}

      {plots.data?.items.length ? (
        <div className={page === 'plots' ? 'farm-plot-workspace' : undefined}>
          {page === 'plots' && (
            <section className="farm-card farm-plot-list">
              <h2>Ruộng của tôi</h2>
              <ul className="farm-entries">
                {plots.data.items.map((item) => (
                  <li className="farm-plot-entry" key={item.plotId}>
                    <div className="farm-plot-identity">
                      <strong>{item.name}</strong>
                      {item.area != null && item.area !== '' && (
                        <small className="tabular-nums">
                          {(Number(item.area) / 10_000).toLocaleString('vi-VN', {
                            maximumFractionDigits: 4,
                          })}{' '}
                          ha
                        </small>
                      )}
                    </div>
                    <div className="farm-plot-actions">
                      <div
                        className="farm-plot-menu-wrap"
                        onBlur={(event) => {
                          const nextTarget = event.relatedTarget;
                          if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget))
                            setOpenPlotMenuId(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') setOpenPlotMenuId(null);
                        }}
                      >
                        <button
                          type="button"
                          className="farm-chip-btn farm-plot-menu-trigger"
                          aria-label={`Thao tác với ruộng ${item.name}`}
                          aria-haspopup="menu"
                          aria-expanded={openPlotMenuId === item.plotId}
                          onClick={() =>
                            setOpenPlotMenuId((openId) =>
                              openId === item.plotId ? null : item.plotId,
                            )
                          }
                        >
                          <span aria-hidden="true">⋮</span>
                        </button>
                        {openPlotMenuId === item.plotId && (
                          <div className="farm-plot-menu" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => showPlotAction('edit', item)}
                            >
                              Chỉnh sửa ruộng
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="danger"
                              onClick={() => showPlotAction('hide', item)}
                            >
                              Xóa ruộng (chỉ soft hide)
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => showPlotAction('details', item)}
                            >
                              Chi tiết ruộng
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className={`farm-chip-btn farm-plot-select-btn${
                          item.plotId === plot?.plotId ? ' active farm-plot-selected' : ''
                        }`}
                        aria-pressed={item.plotId === plot?.plotId}
                        onClick={() => {
                          sessionStorage.setItem(selectedPlotKey, item.plotId);
                          selectPlot(item.plotId);
                          selectSeason('');
                        }}
                      >
                        {item.plotId === plot?.plotId ? 'Đang chọn' : 'Chọn ruộng'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section
            className={page === 'plots' ? 'farm-card farm-plot-detail' : 'farm-card farm-selector'}
          >
            {page === 'plots' && plot && (
              <div className="farm-heading">
                <div>
                  <h2>{plot.name}</h2>
                  <p>
                    {plot.location}
                    {plot.area ? ' · ' + formatArea(Number(plot.area)) : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="farm-primary"
                  disabled={seasons.isPending || seasons.isError}
                  onClick={() => setSeasonDialogOpen(true)}
                >
                  {season ? '+ Tạo mùa vụ' : 'Tạo mùa vụ đầu tiên'}
                </button>
              </div>
            )}
            <label className={page === 'plots' ? 'farm-mobile-plot-picker' : undefined}>
              Ruộng đang theo dõi ({plots.data.items.length})
              <select
                value={plot?.plotId ?? ''}
                onChange={(event) => {
                  sessionStorage.setItem(selectedPlotKey, event.target.value);
                  selectPlot(event.target.value);
                  selectSeason('');
                  setSuccessMsg('');
                }}
              >
                {plots.data.items.map((item) => (
                  <option key={item.plotId} value={item.plotId}>
                    {item.name} · {item.location}
                  </option>
                ))}
              </select>
              {plot && (
                <small className="tabular-nums">
                  {[plot.area ? `Diện tích ${formatArea(Number(plot.area))}` : null, plot.location]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              )}
            </label>
            <label>
              Mùa vụ ({seasons.data?.items.length ?? 0})
              <select
                value={season?.cropSeasonId ?? ''}
                onChange={(event) => {
                  selectSeason(event.target.value);
                  setSuccessMsg('');
                }}
              >
                {!season && (
                  <option value="">{seasons.isFetching ? 'Đang tải…' : 'Chưa có mùa vụ'}</option>
                )}
                {seasons.data?.items.map((item) => (
                  <option key={item.cropSeasonId} value={item.cropSeasonId}>
                    {item.seasonName} ({item.cropType})
                  </option>
                ))}
              </select>
              {season && (
                <small>
                  {[
                    `Giống ${season.cropType}`,
                    season.expectedYield != null
                      ? `Dự kiến ${formatYield(Number(season.expectedYield))}`
                      : null,
                    season.status ? (seasonStatusLabels[season.status] ?? season.status) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              )}
            </label>
            {page === 'plots' && season && (
              <div className="farm-links">
                <Link to="/nhat-ky">Nhật ký canh tác →</Link>
                <Link to="/chi-phi">Chi phí →</Link>
              </div>
            )}
          </section>
        </div>
      ) : (
        !plots.isPending && (
          <section className="farm-card farm-empty-state">
            <h2>Chưa có thửa ruộng nào</h2>
            <p>
              Hãy thêm thửa ruộng đầu tiên bằng nút Thêm ruộng để bắt đầu tạo mùa vụ, ghi nhật ký và
              đăng bán lúa.
            </p>
          </section>
        )
      )}

      {page === 'plots' && plotAction && (
        <dialog
          ref={plotActionDialog}
          className="chat-contract-dialog farm-plot-dialog"
          aria-labelledby="farm-plot-dialog-title"
          onCancel={(event) => {
            event.preventDefault();
            setPlotAction(null);
          }}
        >
          <div className="chat-contract-dialog-heading">
            <h2 id="farm-plot-dialog-title">
              {plotAction.mode === 'details'
                ? 'Chi tiết ruộng'
                : plotAction.mode === 'edit'
                  ? 'Chỉnh sửa ruộng'
                  : 'Xóa ruộng'}
            </h2>
            <button
              type="button"
              className="farm-chip-btn"
              disabled={save.isPending}
              onClick={() => setPlotAction(null)}
            >
              Đóng
            </button>
          </div>
          <div className="chat-contract-dialog-body">
            {save.error && <p className="farm-error" role="alert">{save.error.message}</p>}
            {plotAction.mode === 'details' && (
              <dl className="farm-plot-details-grid">
                <div>
                  <dt>Tên ruộng</dt>
                  <dd>{plotAction.plot.name}</dd>
                </div>
                <div>
                  <dt>Diện tích</dt>
                  <dd>
                    {plotAction.plot.area != null
                      ? formatArea(Number(plotAction.plot.area))
                      : 'Chưa có dữ liệu'}
                  </dd>
                </div>
                <div>
                  <dt>Địa điểm</dt>
                  <dd>{plotAction.plot.location || 'Chưa có dữ liệu'}</dd>
                </div>
                <div>
                  <dt>Mô tả</dt>
                  <dd>{plotAction.plot.description || 'Chưa có mô tả'}</dd>
                </div>
                <div>
                  <dt>Vĩ độ</dt>
                  <dd>{plotAction.plot.latitude ?? 'Chưa có dữ liệu'}</dd>
                </div>
                <div>
                  <dt>Kinh độ</dt>
                  <dd>{plotAction.plot.longitude ?? 'Chưa có dữ liệu'}</dd>
                </div>
              </dl>
            )}
            {plotAction.mode === 'edit' && (
              <FarmingForm
                key={plotAction.plot.plotId}
                title="Thông tin ruộng"
                submitLabel="Lưu thay đổi"
                defaultOpen
                plain
                busy={save.isPending}
                submit={async (fields) => {
                  await save.mutateAsync({
                    path: '/api/v1/plots/' + encodeURIComponent(plotAction.plot.plotId),
                    method: 'PUT',
                    body: {
                      name: String(fields.name ?? '').trim(),
                      area: Number(fields.area),
                      location: String(fields.location ?? '').trim(),
                      description: String(fields.description ?? '').trim() || null,
                      latitude: Number(fields.latitude),
                      longitude: Number(fields.longitude),
                    },
                  });
                  setPlotAction(null);
                  setSuccessMsg(`Đã cập nhật ruộng "${String(fields.name ?? '').trim()}".`);
                }}
              >
                <label>
                  Tên ruộng
                  <input
                    name="name"
                    required
                    maxLength={100}
                    defaultValue={plotAction.plot.name}
                  />
                </label>
                <div className="farm-form-row">
                  <label>
                    Diện tích (m²)
                    <input
                      name="area"
                      required
                      type="number"
                      min="0.01"
                      step="any"
                      defaultValue={plotAction.plot.area ?? ''}
                    />
                  </label>
                  <label>
                    Địa điểm
                    <input
                      name="location"
                      required
                      maxLength={255}
                      defaultValue={plotAction.plot.location}
                    />
                  </label>
                </div>
                <label>
                  Mô tả
                  <textarea
                    name="description"
                    maxLength={1000}
                    rows={3}
                    defaultValue={plotAction.plot.description ?? ''}
                  />
                </label>
                <div className="farm-form-row">
                  <label>
                    Vĩ độ
                    <input
                      name="latitude"
                      required
                      type="number"
                      min="-90"
                      max="90"
                      step="any"
                      defaultValue={plotAction.plot.latitude ?? ''}
                    />
                  </label>
                  <label>
                    Kinh độ
                    <input
                      name="longitude"
                      required
                      type="number"
                      min="-180"
                      max="180"
                      step="any"
                      defaultValue={plotAction.plot.longitude ?? ''}
                    />
                  </label>
                </div>
              </FarmingForm>
            )}
            {plotAction.mode === 'hide' && (
              <div className="farm-form">
                <p>
                  Ruộng “{plotAction.plot.name}” sẽ bị ẩn khỏi danh sách. Dữ liệu không bị xóa vật lý.
                </p>
                <button
                  type="button"
                  className="farm-primary farm-danger-action"
                  disabled={save.isPending}
                  onClick={() => void hidePlot(plotAction.plot)}
                >
                  {save.isPending ? 'Đang ẩn…' : 'Xác nhận ẩn ruộng'}
                </button>
              </div>
            )}
          </div>
        </dialog>
      )}

      {page === 'plots' ? (
        seasonDialogOpen &&
        plot && (
          <dialog
            ref={seasonDialog}
            className="chat-contract-dialog farm-season-dialog"
            aria-labelledby="farm-season-title"
            onCancel={(event) => {
              event.preventDefault();
              setSeasonDialogOpen(false);
            }}
          >
            <div className="chat-contract-dialog-heading">
              <h2 id="farm-season-title">Tạo mùa vụ cho {plot.name}</h2>
              <button
                type="button"
                className="farm-chip-btn"
                disabled={save.isPending}
                onClick={() => setSeasonDialogOpen(false)}
              >
                Đóng
              </button>
            </div>
            <div className="chat-contract-dialog-body">
              <FarmingForm
                key={plot.plotId}
                title="Thông tin mùa vụ"
                submitLabel="Lưu mùa vụ"
                defaultOpen
                plain
                busy={save.isPending}
                submit={async (fields) => {
                  const created = await save.mutateAsync({
                    path: '/api/v1/plots/' + encodeURIComponent(plot.plotId) + '/crop-seasons',
                    body: {
                      seasonName: String(fields.seasonName ?? '').trim(),
                      cropType: String(fields.cropType ?? '').trim(),
                      startDate: String(fields.startDate ?? ''),
                      expectedYield: Number(fields.expectedYield),
                    },
                  });
                  if (
                    created &&
                    typeof created === 'object' &&
                    'cropSeasonId' in created &&
                    typeof created.cropSeasonId === 'string'
                  )
                    selectSeason(created.cropSeasonId);
                  setSeasonDialogOpen(false);
                  setSuccessMsg('Đã tạo mùa vụ mới.');
                }}
              >
                <div className="farm-form-row">
                  <label>
                    Tên mùa vụ
                    <input
                      name="seasonName"
                      required
                      maxLength={100}
                      placeholder="Vụ Đông Xuân 2026"
                    />
                  </label>
                  <label>
                    Giống lúa
                    <input
                      name="cropType"
                      required
                      maxLength={100}
                      placeholder="ST25, OM18, Jasmine 85…"
                    />
                  </label>
                </div>
                <div className="farm-form-row">
                  <label>
                    Ngày bắt đầu
                    <input name="startDate" required type="date" defaultValue={todayIso} />
                  </label>
                  <label>
                    Sản lượng dự kiến (kg)
                    <input
                      name="expectedYield"
                      required
                      type="number"
                      min="0"
                      step="any"
                      placeholder="4500"
                    />
                  </label>
                </div>
              </FarmingForm>
            </div>
          </dialog>
        )
      ) : season ? (
        <>
          <FarmingForm
            key={page + season.cropSeasonId}
            title={page === 'journal' ? 'Ghi công việc mới' : 'Thêm khoản chi mới'}
            submitLabel={page === 'journal' ? 'Lưu công việc' : 'Lưu khoản chi'}
            defaultOpen
            busy={save.isPending}
            submit={async (fields) => {
              if (page === 'journal') {
                await save.mutateAsync({
                  path: seasonPath + '/logs',
                  body: {
                    workType: String(fields.workType ?? 'PLANTING'),
                    workDate: String(fields.workDate ?? ''),
                    description: String(fields.description ?? '').trim() || undefined,
                  },
                });
                setSuccessMsg('Đã ghi nhật ký canh tác.');
              } else {
                await save.mutateAsync({
                  path: seasonPath + '/costs',
                  body: {
                    category: String(fields.category ?? costCategory).trim(),
                    amount: String(fields.amount ?? '0'),
                    incurredDate: String(fields.incurredDate ?? ''),
                    description: String(fields.description ?? '').trim() || undefined,
                  },
                });
                setCostCategory('');
                setSuccessMsg('Đã lưu khoản chi mới.');
              }
            }}
          >
            {page === 'journal' ? (
              <div className="farm-form-row">
                <label>
                  Công việc
                  <select name="workType" defaultValue="PLANTING">
                    <option value="LAND_PREPARATION">Làm đất</option>
                    <option value="PLANTING">Gieo sạ</option>
                    <option value="FERTILIZING">Bón phân</option>
                    <option value="WATERING">Tưới nước</option>
                    <option value="PEST_CONTROL">Phòng trừ sâu bệnh</option>
                    <option value="HARVESTING">Thu hoạch</option>
                  </select>
                </label>
                <label>
                  Ngày thực hiện
                  <input name="workDate" required type="date" defaultValue={todayIso} />
                </label>
              </div>
            ) : (
              <>
                <div className="farm-chip-row" role="group" aria-label="Chọn nhanh loại chi phí">
                  {COST_CATEGORY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`farm-chip-btn ${costCategory === preset ? 'active' : ''}`}
                      onClick={() => setCostCategory(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="farm-form-row">
                  <label>
                    Loại chi phí
                    <input
                      name="category"
                      required
                      maxLength={50}
                      value={costCategory}
                      onChange={(e) => setCostCategory(e.target.value)}
                      placeholder="Phân bón, Giống, Thuốc…"
                    />
                  </label>
                  <label>
                    Số tiền (VNĐ)
                    <input
                      name="amount"
                      required
                      type="number"
                      min="0"
                      step="1"
                      placeholder="1200000"
                    />
                  </label>
                  <label>
                    Ngày chi
                    <input name="incurredDate" required type="date" defaultValue={todayIso} />
                  </label>
                </div>
              </>
            )}
            <label>
              Ghi chú
              <textarea
                name="description"
                maxLength={2000}
                rows={2}
                placeholder="Chi tiết thực hiện hoặc vật tư đã dùng…"
              />
            </label>
          </FarmingForm>

          {report.isPending && <p role="status">Đang tải báo cáo mùa vụ…</p>}
          {report.data && (
            <section className="farm-card">
              <div className="farm-card-head">
                <h2>{page === 'journal' ? 'Công việc đã ghi' : 'Chi phí đã ghi'}</h2>
                {page === 'costs' && (
                  <strong className="farm-total-cost">
                    Tổng chi: {Number(report.data.summary.totalCost || 0).toLocaleString('vi-VN')} ₫
                  </strong>
                )}
              </div>
              {page === 'journal' ? (
                report.data.farmingLogs.length > 0 ? (
                  <ul className="farm-entries">
                    {report.data.farmingLogs.map((item) => (
                      <li key={item.logId}>
                        <div>
                          <strong>
                            {item.description || workTypeLabels[item.workType] || item.workType}
                          </strong>
                          <small>{workTypeLabels[item.workType] ?? item.workType}</small>
                        </div>
                        <time>{item.workDate}</time>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Chưa có công việc nào được ghi nhận cho mùa vụ này.</p>
                )
              ) : report.data.costs.length > 0 ? (
                <ul className="farm-entries">
                  {report.data.costs.map((item) => (
                    <li key={item.costId}>
                      <div>
                        <strong>{item.category}</strong>
                        <small>{item.description || item.incurredDate}</small>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong>{Number(item.amount).toLocaleString('vi-VN')} ₫</strong>
                        <small>{item.incurredDate}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Chưa có khoản chi nào cho mùa vụ này.</p>
              )}
            </section>
          )}
        </>
      ) : (
        <section className="farm-card farm-empty-state">
          <h2>Chưa chọn hoặc chưa có mùa vụ</h2>
          <p>Bạn cần ít nhất một thửa ruộng và mùa vụ trước khi ghi nhật ký hoặc chi phí.</p>
          <div className="farm-links">
            <Link className="farm-primary-link" to="/ruong-vu">
              Đến trang Ruộng và mùa vụ →
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

function FarmingForm({
  title,
  submitLabel,
  busy,
  defaultOpen = false,
  plain = false,
  submit,
  children,
}: {
  title: string;
  submitLabel?: string;
  busy: boolean;
  defaultOpen?: boolean;
  plain?: boolean;
  submit: (body: Record<string, FormDataEntryValue>) => Promise<unknown>;
  children: ReactNode;
}) {
  const form = (
    <form
      className="farm-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        try {
          await submit(Object.fromEntries(new FormData(form)));
          form.reset();
        } catch {
          /* Error alert rendered above. */
        }
      }}
    >
      {children}
      <button className="farm-primary" disabled={busy}>
        {busy ? 'Đang lưu…' : (submitLabel ?? title)}
      </button>
    </form>
  );
  return plain ? (
    form
  ) : (
    <details className="farm-card farm-details" open={defaultOpen}>
      <summary>{title}</summary>
      {form}
    </details>
  );
}

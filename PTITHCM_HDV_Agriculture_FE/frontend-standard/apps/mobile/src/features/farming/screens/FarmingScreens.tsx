import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { colors, radius, spacing } from '@agri/design-tokens';
import {
  Action,
  Banner,
  EmptyState,
  Failure,
  Field,
  FilterChip,
  Loading,
  Screen,
  SegmentedControl,
  StatusBadge,
  ui,
} from '../../../shared/ui/Screen';
import { formatArea, formatDate, formatVND, formatYield } from '../../../shared/utils/formatters';
import { useSession } from '../../users/hooks/useUsers';
import {
  COST_CATEGORY_PRESETS,
  seasonStatusLabels,
  usePlotSeasons,
  usePlots,
  useSaveFarming,
  useSeasonReport,
  workTypeLabels,
} from '../hooks/useFarming';

type FarmingTab = 'plots' | 'journal' | 'costs';

const TAB_OPTIONS: readonly { label: string; value: FarmingTab }[] = [
  { label: 'Ruộng & vụ', value: 'plots' },
  { label: 'Nhật ký', value: 'journal' },
  { label: 'Chi phí', value: 'costs' },
];

const WORK_TYPES = Object.keys(workTypeLabels);

export function FarmingWorkspaceScreen({ initialTab = 'plots' }: { initialTab?: FarmingTab }) {
  const session = useSession();
  const [tab, setTab] = useState<FarmingTab>(initialTab);
  const [selectedPlotId, setSelectedPlotId] = useState('');
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [seasonFormOpen, setSeasonFormOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');

  // Plot form
  const [plotName, setPlotName] = useState('');
  const [plotArea, setPlotArea] = useState('');
  const [plotLocation, setPlotLocation] = useState('');
  const [plotLat, setPlotLat] = useState('10.36');
  const [plotLng, setPlotLng] = useState('106.67');

  // Season form
  const [seasonName, setSeasonName] = useState('');
  const [cropType, setCropType] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expectedYield, setExpectedYield] = useState('');

  // Journal form
  const [workType, setWorkType] = useState('PLANTING');
  const [workDate, setWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [workDesc, setWorkDesc] = useState('');

  // Cost form
  const [costCategory, setCostCategory] = useState('');
  const [costAmount, setCostAmount] = useState('');
  const [costDate, setCostDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [costDesc, setCostDesc] = useState('');

  const plots = usePlots(true);
  const plot =
    plots.data?.items.find((item) => item.plotId === selectedPlotId) ?? plots.data?.items[0];
  const seasons = usePlotSeasons(plot?.plotId, Boolean(plot));
  const season =
    seasons.data?.items.find((item) => item.cropSeasonId === selectedSeasonId) ??
    seasons.data?.items[0];
  const report = useSeasonReport(season?.cropSeasonId, Boolean(season && tab !== 'plots'));
  const save = useSaveFarming();

  if (!session?.tokens) return <Redirect href="/" />;
  if (session.role !== 'FARMER') {
    return (
      <Screen title="Canh tác" subtitle="Chức năng này chỉ dành cho Nhà nông.">
        <Action title="Về tổng quan" onPress={() => router.replace('/tong-quan')} />
      </Screen>
    );
  }

  const title =
    tab === 'plots' ? 'Ruộng và mùa vụ' : tab === 'journal' ? 'Nhật ký canh tác' : 'Chi phí vụ mùa';

  async function submitPlot() {
    setFormError('');
    setNotice('');
    if (!plotName.trim() || !plotLocation.trim() || !Number(plotArea)) {
      setFormError('Vui lòng nhập tên ruộng, diện tích và địa điểm.');
      return;
    }
    try {
      await save.mutateAsync({
        path: '/api/v1/plots',
        body: {
          name: plotName.trim(),
          area: Number(plotArea),
          location: plotLocation.trim(),
          latitude: Number(plotLat),
          longitude: Number(plotLng),
        },
      });
      setPlotName('');
      setPlotArea('');
      setPlotLocation('');
      setFormOpen(false);
      setNotice('Đã thêm thửa ruộng mới.');
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Không thêm được ruộng.');
    }
  }

  async function submitSeason() {
    if (!plot) return;
    setFormError('');
    setNotice('');
    if (!seasonName.trim() || !cropType.trim()) {
      setFormError('Vui lòng nhập tên mùa vụ và giống lúa.');
      return;
    }
    try {
      await save.mutateAsync({
        path: `/api/v1/plots/${encodeURIComponent(plot.plotId)}/crop-seasons`,
        body: {
          seasonName: seasonName.trim(),
          cropType: cropType.trim(),
          startDate,
          expectedYield: Number(expectedYield || 0),
        },
      });
      setSeasonName('');
      setCropType('');
      setExpectedYield('');
      setSeasonFormOpen(false);
      setNotice('Đã tạo mùa vụ mới.');
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Không tạo được mùa vụ.');
    }
  }

  async function submitLog() {
    if (!season) return;
    setFormError('');
    setNotice('');
    try {
      await save.mutateAsync({
        path: `/api/v1/crop-seasons/${encodeURIComponent(season.cropSeasonId)}/logs`,
        body: {
          workType,
          workDate,
          description: workDesc.trim() || undefined,
        },
      });
      setWorkDesc('');
      setFormOpen(false);
      setNotice('Đã ghi nhật ký canh tác.');
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Không lưu được nhật ký.');
    }
  }

  async function submitCost() {
    if (!season) return;
    setFormError('');
    setNotice('');
    if (!costCategory.trim() || !costAmount.trim()) {
      setFormError('Vui lòng nhập loại chi phí và số tiền.');
      return;
    }
    try {
      await save.mutateAsync({
        path: `/api/v1/crop-seasons/${encodeURIComponent(season.cropSeasonId)}/costs`,
        body: {
          category: costCategory.trim(),
          amount: costAmount.trim(),
          incurredDate: costDate,
          description: costDesc.trim() || undefined,
        },
      });
      setCostCategory('');
      setCostAmount('');
      setCostDesc('');
      setFormOpen(false);
      setNotice('Đã lưu khoản chi mới.');
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Không lưu được khoản chi.');
    }
  }

  return (
    <Screen
      title={title}
      headerRight={
        plot && season ? (
          <Action
            title="Đăng bán"
            compact
            onPress={() =>
              router.push({
                pathname: '/bai-dang/tao-moi',
                params: { plotId: plot.plotId, cropSeasonId: season.cropSeasonId },
              })
            }
          />
        ) : undefined
      }
      refreshing={plots.isRefetching || seasons.isRefetching || report.isRefetching}
      onRefresh={() => {
        void plots.refetch();
        if (plot) void seasons.refetch();
        if (season && tab !== 'plots') void report.refetch();
      }}
    >
      <SegmentedControl
        options={TAB_OPTIONS}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setFormOpen(false);
          setFormError('');
          setNotice('');
        }}
      />

      {notice ? <Banner message={notice} tone="success" /> : null}
      {plots.error && <Failure error={plots.error} retry={() => void plots.refetch()} />}
      {seasons.error && <Failure error={seasons.error} retry={() => void seasons.refetch()} />}
      {report.error && <Failure error={report.error} retry={() => void report.refetch()} />}

      {plots.isPending ? (
        <Loading label="Đang tải danh sách thửa ruộng…" />
      ) : !plots.data?.items.length ? (
        <EmptyState
          title="Chưa có thửa ruộng"
          description="Thêm thửa ruộng đầu tiên để tạo mùa vụ, ghi nhật ký và đăng bán lúa."
          actionLabel="+ Thêm ruộng"
          onAction={() => {
            setTab('plots');
            setFormOpen(true);
          }}
        />
      ) : (
        <View style={ui.card}>
          <Text style={ui.label}>Chọn thửa ruộng</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {plots.data.items.map((item) => (
              <FilterChip
                key={item.plotId}
                label={item.name}
                active={item.plotId === plot?.plotId}
                onPress={() => {
                  setSelectedPlotId(item.plotId);
                  setSelectedSeasonId('');
                }}
              />
            ))}
          </ScrollView>
          {plot && (
            <Text style={[ui.caption, ui.tabular]}>
              {plot.location}
              {plot.area ? ` · ${formatArea(plot.area)}` : ''}
            </Text>
          )}

          <View style={ui.divider} />
          <View style={ui.rowBetween}>
            <Text style={ui.label}>Mùa vụ</Text>
            {plot && (
              <Action
                title={seasonFormOpen ? 'Đóng' : '+ Tạo vụ'}
                compact
                secondary
                onPress={() => setSeasonFormOpen((open) => !open)}
              />
            )}
          </View>
          {(seasons.data?.items.length ?? 0) > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {seasons.data!.items.map((item) => (
                <FilterChip
                  key={item.cropSeasonId}
                  label={`${item.seasonName} (${item.cropType})`}
                  active={item.cropSeasonId === season?.cropSeasonId}
                  onPress={() => setSelectedSeasonId(item.cropSeasonId)}
                />
              ))}
            </ScrollView>
          ) : (
            <Text style={ui.caption}>Ruộng này chưa có mùa vụ nào.</Text>
          )}
          {season && (
            <View style={ui.row}>
              <StatusBadge label={`Giống ${season.cropType}`} tone="brand" />
              {season.status && (
                <StatusBadge
                  label={seasonStatusLabels[season.status] ?? season.status}
                  tone="info"
                />
              )}
              {season.expectedYield != null && (
                <StatusBadge
                  label={`Dự kiến ${formatYield(season.expectedYield)}`}
                  tone="neutral"
                />
              )}
            </View>
          )}
        </View>
      )}

      {seasonFormOpen && plot && (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Tạo mùa vụ cho {plot.name}</Text>
          <Field
            label="Tên mùa vụ"
            placeholder="Vụ Đông Xuân 2026"
            value={seasonName}
            onChangeText={setSeasonName}
          />
          <Field
            label="Giống lúa"
            placeholder="ST25, OM18…"
            value={cropType}
            onChangeText={setCropType}
          />
          <Field
            label="Ngày bắt đầu (YYYY-MM-DD)"
            numeric
            value={startDate}
            onChangeText={setStartDate}
          />
          <Field
            label="Sản lượng dự kiến (kg)"
            keyboardType="numeric"
            numeric
            placeholder="4500"
            value={expectedYield}
            onChangeText={setExpectedYield}
          />
          {formError ? <Banner message={formError} tone="error" /> : null}
          <Action
            title={save.isPending ? 'Đang lưu…' : 'Lưu mùa vụ'}
            busy={save.isPending}
            onPress={() => void submitSeason()}
          />
        </View>
      )}

      {tab === 'plots' && (
        <View style={ui.card}>
          <View style={ui.rowBetween}>
            <Text style={ui.sectionTitle}>Thêm thửa ruộng</Text>
            <Action
              title={formOpen ? 'Đóng' : '+ Thêm ruộng'}
              compact
              secondary={formOpen}
              onPress={() => {
                setFormError('');
                setFormOpen((open) => !open);
              }}
            />
          </View>
          {formOpen && (
            <>
              <Field
                label="Tên ruộng"
                placeholder="Ruộng Gò Công Đông"
                value={plotName}
                onChangeText={setPlotName}
              />
              <Field
                label="Diện tích (m²)"
                keyboardType="numeric"
                numeric
                placeholder="5000"
                value={plotArea}
                onChangeText={setPlotArea}
              />
              <Field
                label="Địa điểm"
                placeholder="Xã Tân Trung, Tiền Giang"
                value={plotLocation}
                onChangeText={setPlotLocation}
              />
              <View style={styles.twoCol}>
                <View style={ui.flex}>
                  <Field label="Vĩ độ" numeric value={plotLat} onChangeText={setPlotLat} />
                </View>
                <View style={ui.flex}>
                  <Field label="Kinh độ" numeric value={plotLng} onChangeText={setPlotLng} />
                </View>
              </View>
              {formError ? <Banner message={formError} tone="error" /> : null}
              <Action
                title={save.isPending ? 'Đang lưu…' : 'Lưu thửa ruộng'}
                busy={save.isPending}
                onPress={() => void submitPlot()}
              />
            </>
          )}
        </View>
      )}

      {tab === 'journal' && season && (
        <View style={ui.card}>
          <View style={ui.rowBetween}>
            <Text style={ui.sectionTitle}>Nhật ký công việc</Text>
            <Action
              title={formOpen ? 'Đóng' : '+ Ghi việc'}
              compact
              onPress={() => {
                setFormError('');
                setFormOpen((open) => !open);
              }}
            />
          </View>
          {formOpen && (
            <View style={styles.subForm}>
              <Text style={ui.label}>Loại công việc</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {WORK_TYPES.map((wt) => (
                  <FilterChip
                    key={wt}
                    label={workTypeLabels[wt]}
                    active={workType === wt}
                    onPress={() => setWorkType(wt)}
                  />
                ))}
              </ScrollView>
              <Field
                label="Ngày thực hiện (YYYY-MM-DD)"
                numeric
                value={workDate}
                onChangeText={setWorkDate}
              />
              <Field
                label="Ghi chú"
                placeholder="Chi tiết công việc hoặc vật tư đã dùng"
                multiline
                value={workDesc}
                onChangeText={setWorkDesc}
              />
              {formError ? <Banner message={formError} tone="error" /> : null}
              <Action
                title={save.isPending ? 'Đang lưu…' : 'Lưu công việc'}
                busy={save.isPending}
                onPress={() => void submitLog()}
              />
            </View>
          )}
          {report.isPending ? (
            <Loading label="Đang tải nhật ký…" />
          ) : (report.data?.farmingLogs.length ?? 0) === 0 ? (
            <Text style={ui.caption}>Chưa có ghi chép công việc cho mùa vụ này.</Text>
          ) : (
            report.data!.farmingLogs.map((log) => (
              <View key={log.logId} style={styles.entryItem}>
                <View style={ui.rowBetween}>
                  <Text style={styles.entryTitle}>
                    {workTypeLabels[log.workType] ?? log.workType}
                  </Text>
                  <Text style={[ui.caption, ui.tabular]}>{formatDate(log.workDate)}</Text>
                </View>
                {log.description ? <Text style={ui.subtitle}>{log.description}</Text> : null}
              </View>
            ))
          )}
        </View>
      )}

      {tab === 'costs' && season && (
        <View style={ui.card}>
          <View style={ui.rowBetween}>
            <View>
              <Text style={ui.sectionTitle}>Chi phí mùa vụ</Text>
              <Text style={[ui.caption, ui.tabular]}>
                Tổng chi: {formatVND(report.data?.summary.totalCost ?? 0)}
              </Text>
            </View>
            <Action
              title={formOpen ? 'Đóng' : '+ Thêm chi'}
              compact
              onPress={() => {
                setFormError('');
                setFormOpen((open) => !open);
              }}
            />
          </View>
          {formOpen && (
            <View style={styles.subForm}>
              <Text style={ui.label}>Chọn nhanh loại chi phí</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {COST_CATEGORY_PRESETS.map((preset) => (
                  <FilterChip
                    key={preset}
                    label={preset}
                    active={costCategory === preset}
                    onPress={() => setCostCategory(preset)}
                  />
                ))}
              </ScrollView>
              <Field
                label="Loại chi phí"
                placeholder="Phân bón, Giống, Thuốc…"
                value={costCategory}
                onChangeText={setCostCategory}
              />
              <Field
                label="Số tiền (VNĐ)"
                keyboardType="numeric"
                numeric
                placeholder="1200000"
                value={costAmount}
                onChangeText={setCostAmount}
              />
              <Field
                label="Ngày chi (YYYY-MM-DD)"
                numeric
                value={costDate}
                onChangeText={setCostDate}
              />
              <Field
                label="Ghi chú"
                placeholder="Chi tiết khoản chi"
                multiline
                value={costDesc}
                onChangeText={setCostDesc}
              />
              {formError ? <Banner message={formError} tone="error" /> : null}
              <Action
                title={save.isPending ? 'Đang lưu…' : 'Lưu khoản chi'}
                busy={save.isPending}
                onPress={() => void submitCost()}
              />
            </View>
          )}
          {report.isPending ? (
            <Loading label="Đang tải chi phí…" />
          ) : (report.data?.costs.length ?? 0) === 0 ? (
            <Text style={ui.caption}>Chưa có khoản chi nào cho mùa vụ này.</Text>
          ) : (
            report.data!.costs.map((cost) => (
              <View key={cost.costId} style={styles.entryItem}>
                <View style={ui.rowBetween}>
                  <Text style={styles.entryTitle}>{cost.category}</Text>
                  <Text style={[styles.amountText, ui.tabular]}>{formatVND(cost.amount)}</Text>
                </View>
                <Text style={[ui.caption, ui.tabular]}>{formatDate(cost.incurredDate)}</Text>
                {cost.description ? <Text style={ui.subtitle}>{cost.description}</Text> : null}
              </View>
            ))
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipRow: { gap: 8, paddingRight: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  subForm: {
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: spacing.md,
  },
  entryItem: {
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: 4,
  },
  entryTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  amountText: { fontSize: 14.5, fontWeight: '700', color: colors.brand900 },
});

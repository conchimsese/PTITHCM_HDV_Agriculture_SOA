import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '../../../shared/api/runtime';
import { useSession } from '../../users/hooks/useUsers';

export type LivePlot = {
  plotId: string;
  name: string;
  area?: number | string;
  location: string;
  description?: string | null;
  latitude?: number;
  longitude?: number;
  isVisible?: boolean;
};

export type LiveSeason = {
  cropSeasonId: string;
  plotId?: string;
  seasonName: string;
  cropType: string;
  startDate?: string;
  expectedYield?: number | string | null;
  actualYield?: number | string | null;
  status?: string;
};

export type LiveSeasonReport = {
  cropSeason?: LiveSeason;
  plot?: LivePlot;
  farmingLogs: {
    logId: string;
    workDate: string;
    description?: string | null;
    workType: string;
    quantity?: number | string | null;
    unit?: string | null;
  }[];
  costs: {
    costId: string;
    incurredDate: string;
    category: string;
    amount: string | number;
    description?: string | null;
  }[];
  summary: {
    totalCost: number | string;
    expectedYield?: number | string | null;
    actualYield?: number | string | null;
  };
};

export const workTypeLabels: Record<string, string> = {
  LAND_PREPARATION: 'Làm đất',
  PLANTING: 'Gieo sạ',
  FERTILIZING: 'Bón phân',
  WATERING: 'Tưới nước',
  PEST_CONTROL: 'Phòng trừ sâu bệnh',
  HARVESTING: 'Thu hoạch',
};

export const seasonStatusLabels: Record<string, string> = {
  PLANNED: 'Sắp bắt đầu',
  IN_PROGRESS: 'Đang canh tác',
  ACTIVE: 'Đang canh tác',
  COMPLETED: 'Đã thu hoạch',
};

export const COST_CATEGORY_PRESETS = [
  'Phân bón',
  'Thuốc BVTV',
  'Lúa giống',
  'Công làm / Cắt gặt',
  'Bơm nước',
] as const;

export function usePlots(enabled = true) {
  const session = useSession();
  return useQuery({
    queryKey: ['farming', session?.accountId, 'plots'],
    enabled: Boolean(session?.tokens && session.role === 'FARMER' && enabled),
    queryFn: ({ signal }) =>
      http.request<{ items: LivePlot[] }>('/api/v1/plots?size=100', { signal }),
  });
}

export function usePlotSeasons(plotId?: string, enabled = true) {
  const session = useSession();
  return useQuery({
    queryKey: ['farming', session?.accountId, 'seasons', plotId],
    enabled: Boolean(session?.tokens && session.role === 'FARMER' && plotId && enabled),
    queryFn: ({ signal }) =>
      http.request<{ items: LiveSeason[] }>(
        `/api/v1/plots/${encodeURIComponent(plotId!)}/crop-seasons`,
        { signal },
      ),
  });
}

export function useSeasonReport(seasonId?: string, enabled = true) {
  const session = useSession();
  return useQuery({
    queryKey: ['farming', session?.accountId, 'report', seasonId],
    enabled: Boolean(session?.tokens && session.role === 'FARMER' && seasonId && enabled),
    queryFn: ({ signal }) =>
      http.request<LiveSeasonReport>(
        `/api/v1/crop-seasons/${encodeURIComponent(seasonId!)}/report`,
        { signal },
      ),
  });
}

export function useSaveFarming() {
  const session = useSession();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: Record<string, unknown> }) =>
      http.request<unknown>(path, { method: 'POST', body }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['farming', session?.accountId] });
    },
  });
}

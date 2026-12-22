import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OfferDTO, OfferFilterQuery, Page } from '@agri/contracts';
import { tradingApi } from '../../../shared/api/runtime';

/**
 * Hook to fetch paginated offers with filtering
 */
export function useOffers(query: OfferFilterQuery = {}) {
  return useQuery<Page<OfferDTO>, Error>({
    queryKey: ['offers', query],
    queryFn: ({ signal }) => tradingApi.listOffers(query, signal),
  });
}

/**
 * Hook to accept an offer (Farmer action)
 */
export function useAcceptOffer() {
  const queryClient = useQueryClient();

  return useMutation<OfferDTO, Error, string>({
    mutationFn: async (offerId: string) => {
      return tradingApi.acceptOffer(offerId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chat'] });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['offers'] });
      void queryClient.invalidateQueries({ queryKey: ['listings'] });
      void queryClient.invalidateQueries({ queryKey: ['listing'] });
    },
  });
}

/**
 * Hook to reject an offer (Farmer action)
 */
export function useRejectOffer() {
  const queryClient = useQueryClient();

  return useMutation<OfferDTO, Error, string>({
    mutationFn: async (offerId: string) => {
      return tradingApi.rejectOffer(offerId);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['offers'] });
      void queryClient.invalidateQueries({ queryKey: ['listings'] });
      void queryClient.invalidateQueries({ queryKey: ['listing'] });
    },
  });
}

/**
 * Hook to cancel an offer (Trader action)
 */
export function useCancelOffer() {
  const queryClient = useQueryClient();

  return useMutation<OfferDTO, Error, string>({
    mutationFn: async (offerId: string) => {
      return tradingApi.cancelOffer(offerId);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['offers'] });
      void queryClient.invalidateQueries({ queryKey: ['listings'] });
      void queryClient.invalidateQueries({ queryKey: ['listing'] });
    },
  });
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  singleResponseSchema,
  uploadImagesResponseSchema,
  type CreateListingRequest,
  type CreateOfferRequest,
  type ListingFilterQuery,
  type OfferFilterQuery,
  type UpdateListingRequest,
  type UploadImagesResponse,
} from '@agri/contracts';
import { http, tradingApi } from '../../../shared/api/runtime';
import { useSession } from '../../users/hooks/useUsers';
import type { NativeImageAsset } from '../../chat/hooks/useChat';
import { createNativeMultipartImagePart } from '../../../shared/utils/mediaUrl';

export async function uploadListingImageNative(asset: NativeImageAsset): Promise<string[]> {
  const formData = new FormData();
  formData.append('images', createNativeMultipartImagePart(asset));
  const res = await http.request<{ data: UploadImagesResponse }>('/api/v1/listings/upload', {
    method: 'POST',
    formData,
    schema: singleResponseSchema(uploadImagesResponseSchema),
  });
  return res.data.urls;
}

export function useListings(params: ListingFilterQuery = {}, enabled = true) {
  const session = useSession();
  return useQuery({
    queryKey: ['listings', session?.accountId, params],
    enabled: Boolean(session?.tokens && enabled),
    queryFn: ({ signal }) => tradingApi.getListings(params, signal),
  });
}

export function useListingDetail(listingId: string) {
  const session = useSession();
  return useQuery({
    queryKey: ['listing', session?.accountId, listingId],
    enabled: Boolean(session?.tokens && listingId),
    queryFn: ({ signal }) => tradingApi.getListingDetail(listingId, signal),
  });
}

export function useCreateListing() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateListingRequest) => tradingApi.createListing(payload),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['listings'] });
    },
  });
}

export function useUpdateListing() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ listingId, payload }: { listingId: string; payload: UpdateListingRequest }) =>
      tradingApi.updateListing(listingId, payload),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['listings'] });
      void cache.invalidateQueries({ queryKey: ['listing'] });
    },
  });
}

export function useDeleteListing() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (listingId: string) => tradingApi.deleteListing(listingId),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['listings'] });
      void cache.invalidateQueries({ queryKey: ['listing'] });
    },
  });
}

export function useOffers(params: OfferFilterQuery = {}, enabled = true) {
  const session = useSession();
  return useQuery({
    queryKey: ['offers', session?.accountId, params],
    enabled: Boolean(session?.tokens && enabled),
    queryFn: ({ signal }) => tradingApi.listOffers(params, signal),
  });
}

export function useCreateOffer() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateOfferRequest) => tradingApi.createOffer(payload),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['offers'] });
      void cache.invalidateQueries({ queryKey: ['listing'] });
    },
  });
}

export function useAcceptOffer() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (offerId: string) => tradingApi.acceptOffer(offerId),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['offers'] });
      void cache.invalidateQueries({ queryKey: ['chat'] });
      void cache.invalidateQueries({ queryKey: ['listing'] });
      void cache.invalidateQueries({ queryKey: ['listings'] });
    },
  });
}

export function useRejectOffer() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (offerId: string) => tradingApi.rejectOffer(offerId),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['offers'] });
    },
  });
}

export function useCancelOffer() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (offerId: string) => tradingApi.cancelOffer(offerId),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['offers'] });
    },
  });
}

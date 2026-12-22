import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from './useApi';

export function useThongBaoList(page = 1) {
  return useQuery({
    queryKey: ['thong-bao', 'list', page],
    queryFn: () => api.get('/thong-bao', { params: { page, limit: 30 } }),
    staleTime: 10_000,
  });
}

// Số chưa đọc cho chuông trên thanh trên cùng — hỏi lại mỗi phút
export function useThongBaoChuaDoc(enabled = true) {
  return useQuery({
    queryKey: ['thong-bao', 'chua-doc'],
    queryFn: () => api.get('/thong-bao/chua-doc'),
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

export function useDanhDauDaDoc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.post(`/thong-bao/${id}/da-doc`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['thong-bao'] }),
  });
}

export function useDocHet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/thong-bao/da-doc-het'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['thong-bao'] }),
  });
}

export function usePushTrangThaiChung() {
  return useQuery({
    queryKey: ['thong-bao', 'push'],
    queryFn: () => api.get('/thong-bao/push/trang-thai'),
    staleTime: 30_000,
  });
}

export function useGuiThuChung() {
  return useMutation({ mutationFn: () => api.post('/thong-bao/push/gui-thu') });
}

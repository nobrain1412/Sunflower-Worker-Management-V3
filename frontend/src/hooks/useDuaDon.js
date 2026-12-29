import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from './useApi';

export function useDuaDonList(ngay) {
  return useQuery({
    queryKey: ['dua-don', ngay],
    queryFn: () => api.get('/dua-don', { params: { ngay } }),
    enabled: !!ngay,
    staleTime: 10_000,
  });
}

export function useThemDuaDon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => api.post('/dua-don', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dua-don'] }),
  });
}

// Người mới chưa có trong hệ thống: tạo hồ sơ tạm và thêm vào danh sách ngày đã chọn
export function useThemNguoiMoiDuaDon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => api.post('/dua-don/nguoi-tam', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dua-don'] });
      qc.invalidateQueries({ queryKey: ['ktx'] });
    },
  });
}

export function useCapNhatDuaDon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => api.put(`/dua-don/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dua-don'] }),
  });
}

export function usePushTrangThai() {
  return useQuery({
    queryKey: ['dua-don', 'push'],
    queryFn: () => api.get('/dua-don/push/trang-thai'),
    staleTime: 60_000,
  });
}

export function useGuiThu() {
  return useMutation({ mutationFn: () => api.post('/dua-don/push/gui-thu') });
}

export function useGuiNgay() {
  return useMutation({ mutationFn: () => api.post('/dua-don/push/gui-ngay') });
}

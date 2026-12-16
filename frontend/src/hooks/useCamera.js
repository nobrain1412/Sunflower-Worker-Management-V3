// Camera Imou ở cổng + đăng ký khuôn mặt (chỉ admin).
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from './useApi';

const KEY = 'camera';
const DK = '/camera/dang-ky';

function useMut(fn) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }) });
}

export function useCameraTrangThai() {
  return useQuery({ queryKey: [KEY, 'trang-thai'], queryFn: () => api.get('/camera/trang-thai'), staleTime: 30_000 });
}
export function useDongBoCamera() { return useMut(() => api.post('/camera/dong-bo')); }

export function useSuKienCamera(params) {
  return useQuery({
    queryKey: [KEY, 'su-kien', params],
    queryFn: () => api.get('/camera/su-kien', { params }),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
}

// Ảnh trả dạng data URL (thẻ <img> không mang token đăng nhập được). Không lưu đệm lâu.
export function useAnhSuKien(id, enabled = true) {
  return useQuery({
    queryKey: [KEY, 'anh-su-kien', id],
    queryFn: () => api.get(`/camera/su-kien/${id}/anh`),
    enabled: !!id && enabled,
    staleTime: 60_000,
    gcTime: 120_000,
    retry: false,
  });
}
export function useAnhKhuonMat(id) {
  return useQuery({
    queryKey: [KEY, 'anh-mat', id],
    queryFn: () => api.get(`${DK}/khuon-mat/${id}/anh`),
    enabled: !!id,
    staleTime: 60_000,
    gcTime: 120_000,
    retry: false,
  });
}

export function useCanhBaoCamera(params) {
  return useQuery({
    queryKey: [KEY, 'canh-bao', params],
    queryFn: () => api.get('/camera/canh-bao', { params }),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
}
export function useXuLyCanhBaoCamera() { return useMut(({ id, ...d }) => api.put(`/camera/canh-bao/${id}`, d)); }

export function useLuuCamera() {
  return useMut(({ id, ...d }) => (id ? api.put(`/camera/camera/${id}`, d) : api.post('/camera/camera', d)));
}
export function useXoaCamera() { return useMut((id) => api.delete(`/camera/camera/${id}`)); }

export function useDongYList() {
  return useQuery({ queryKey: [KEY, 'dong-y'], queryFn: () => api.get(`${DK}/dong-y`) });
}
export function useGhiDongY() { return useMut((d) => api.post(`${DK}/dong-y`, d)); }
export function useRutDongY() { return useMut((congNhanId) => api.post(`${DK}/dong-y/rut`, { cong_nhan_id: congNhanId })); }

export function useKhuonMatList() {
  return useQuery({ queryKey: [KEY, 'khuon-mat'], queryFn: () => api.get(`${DK}/khuon-mat`) });
}
export function useThemKhuonMat() { return useMut((d) => api.post(`${DK}/khuon-mat`, d)); }
export function useXoaKhuonMat() { return useMut((id) => api.delete(`${DK}/khuon-mat/${id}`)); }
export function useTinhLaiVector() { return useMut(() => api.post(`${DK}/khuon-mat/tinh-lai`)); }

export function useAnhCameraGanDay(enabled) {
  return useQuery({ queryKey: [KEY, 'anh-gan-day'], queryFn: () => api.get(`${DK}/anh-camera-gan-day`), enabled });
}

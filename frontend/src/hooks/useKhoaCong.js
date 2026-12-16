// Khoá cổng vân tay (Tuya): log ra vào, gán vân tay, cảnh báo, cài đặt khoá & giờ làm.
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from './useApi';

const KEY = 'khoa-cong';

function useMut(fn) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }) });
}

export function useKhoaCongTrangThai() {
  return useQuery({ queryKey: [KEY, 'trang-thai'], queryFn: () => api.get('/khoa-cong/trang-thai'), staleTime: 30_000 });
}

export function useDongBoKhoaCong() {
  return useMut(() => api.post('/khoa-cong/dong-bo'));
}

export function useKhoaCongLog(params) {
  return useQuery({
    queryKey: [KEY, 'log', params],
    queryFn: () => api.get('/khoa-cong/log', { params }),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
}

export function useKhoaCongCuaCongNhan(congNhanId, enabled = true) {
  return useQuery({
    queryKey: [KEY, 'cong-nhan', congNhanId],
    queryFn: () => api.get(`/khoa-cong/cong-nhan/${congNhanId}`, { params: { limit: 60 } }),
    enabled: !!congNhanId && enabled,
    staleTime: 30_000,
  });
}

// ─── Gán vân tay ──────────────────────────────────────────
export function useVanTayList(params = {}) {
  return useQuery({ queryKey: [KEY, 'van-tay', params], queryFn: () => api.get('/khoa-cong/van-tay', { params }) });
}
export function useChuaGan() {
  return useQuery({ queryKey: [KEY, 'chua-gan'], queryFn: () => api.get('/khoa-cong/chua-gan'), staleTime: 15_000 });
}
export function useGanVanTay() { return useMut((data) => api.post('/khoa-cong/van-tay', data)); }
export function useBoGanVanTay() { return useMut((id) => api.delete(`/khoa-cong/van-tay/${id}`)); }

// ─── Cảnh báo ─────────────────────────────────────────────
export function useCanhBaoList(params) {
  return useQuery({
    queryKey: [KEY, 'canh-bao', params],
    queryFn: () => api.get('/khoa-cong/canh-bao', { params }),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
}
export function useXuLyCanhBao() {
  return useMut(({ id, ...data }) => api.put(`/khoa-cong/canh-bao/${id}`, data));
}

// ─── Cài đặt ──────────────────────────────────────────────
const CD = '/khoa-cong/cai-dat';
export function useLuuKhoa() {
  return useMut(({ id, ...data }) => (id ? api.put(`${CD}/khoa/${id}`, data) : api.post(`${CD}/khoa`, data)));
}
export function useXoaKhoa() { return useMut((id) => api.delete(`${CD}/khoa/${id}`)); }

export function useCaLamList() {
  return useQuery({ queryKey: [KEY, 'ca'], queryFn: () => api.get(`${CD}/ca`) });
}
export function useLuuCa() {
  return useMut(({ id, ...data }) => (id ? api.put(`${CD}/ca/${id}`, data) : api.post(`${CD}/ca`, data)));
}
export function useXoaCa() { return useMut((id) => api.delete(`${CD}/ca/${id}`)); }

export function useApDungCaList() {
  return useQuery({ queryKey: [KEY, 'ap-dung-ca'], queryFn: () => api.get(`${CD}/ap-dung-ca`) });
}
export function useGanCa() { return useMut((data) => api.post(`${CD}/ap-dung-ca`, data)); }
export function useBoGanCa() { return useMut((id) => api.delete(`${CD}/ap-dung-ca/${id}`)); }

export function useNgayNghiList() {
  return useQuery({ queryKey: [KEY, 'ngay-nghi'], queryFn: () => api.get(`${CD}/ngay-nghi`) });
}
export function useThemNgayNghi() { return useMut((data) => api.post(`${CD}/ngay-nghi`, data)); }
export function useXoaNgayNghi() { return useMut((id) => api.delete(`${CD}/ngay-nghi/${id}`)); }

// Bật / tắt thông báo đẩy (Web Push) cho thiết bị đang dùng.
// Dùng /api/thong-bao/push/* để MỌI tài khoản (vender, quản lý...) bật được, không chỉ người có quyền KTX.
import api from '../hooks/useApi';

export function hoTroThongBao() {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

// iPhone chỉ nhận thông báo khi trang đã được "Thêm vào Màn hình chính" (iOS 16.4+)
export function laIphoneChuaCaiApp() {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
  return ios && !standalone;
}

function base64UrlToUint8(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function layDangKySw() {
  return navigator.serviceWorker.register('/sw.js');
}

export async function dangKyHienTai() {
  if (!hoTroThongBao()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function batThongBao(vapidPublicKey) {
  if (!hoTroThongBao()) throw new Error('Trình duyệt này không hỗ trợ thông báo đẩy');
  if (!vapidPublicKey) throw new Error('Máy chủ chưa cấu hình thông báo đẩy');
  const quyen = await Notification.requestPermission();
  if (quyen !== 'granted') throw new Error('Bạn chưa cho phép thông báo. Hãy bật lại trong cài đặt trình duyệt.');
  const reg = await layDangKySw();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToUint8(vapidPublicKey),
    });
  }
  const json = sub.toJSON();
  await api.post('/thong-bao/push/dang-ky', { endpoint: json.endpoint, keys: json.keys });
  return sub;
}

export async function tatThongBao() {
  const sub = await dangKyHienTai();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await api.post('/thong-bao/push/huy-dang-ky', { endpoint });
}

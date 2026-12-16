/**
 * Client Tuya GIẢ để chạy thử trên máy (TUYA_MOCK=true), không cần khoá Tuya.
 * Sinh log cố định theo ngày (đồng bộ lại không bị trùng), có cả lần mở trong giờ
 * làm và chuỗi vân tay sai để thấy cảnh báo. KHÔNG bật trên production.
 */
const DUONG_DAN_MO = 'door-lock/open-logs';

// Mỗi ngày: vân tay 1–4 đi ra sáng, về chiều; vân tay 3 mở lúc 10:12 (trong giờ làm);
// 15:01–15:03 có 3 lần vân tay sai liên tiếp.
const MAU_NGAY = [
  { gio: '06:41', code: 'unlock_fingerprint', value: 1 },
  { gio: '06:44', code: 'unlock_fingerprint', value: 2 },
  { gio: '06:52', code: 'unlock_fingerprint', value: 3 },
  { gio: '07:03', code: 'unlock_fingerprint', value: 4 },
  { gio: '10:12', code: 'unlock_fingerprint', value: 3 },
  { gio: '12:30', code: 'unlock_app', value: 'gia' },
  { gio: '15:01', code: 'alarm_lock', value: 'wrong_finger', baoDong: true },
  { gio: '15:02', code: 'alarm_lock', value: 'wrong_finger', baoDong: true },
  { gio: '15:03', code: 'alarm_lock', value: 'wrong_finger', baoDong: true },
  { gio: '17:35', code: 'unlock_fingerprint', value: 1 },
  { gio: '17:48', code: 'unlock_fingerprint', value: 2 },
  { gio: '18:05', code: 'unlock_fingerprint', value: 4 },
  { gio: '21:40', code: 'unlock_fingerprint', value: 9 }, // chưa gán ai
];

function sinhLog(startMs, endMs, baoDong) {
  const ngayDau = new Date(startMs + 7 * 3600e3).toISOString().slice(0, 10);
  const ngayCuoi = new Date(endMs + 7 * 3600e3).toISOString().slice(0, 10);
  const logs = [];
  for (let d = new Date(`${ngayDau}T00:00:00Z`); d.toISOString().slice(0, 10) <= ngayCuoi;
    d = new Date(d.getTime() + 86400e3)) {
    const ngay = d.toISOString().slice(0, 10);
    for (const m of MAU_NGAY) {
      if (!!m.baoDong !== baoDong) continue;
      const t = new Date(`${ngay}T${m.gio}:00+07:00`).getTime();
      if (t >= startMs && t <= endMs) logs.push({ update_time: t, status: [{ code: m.code, value: m.value }] });
    }
  }
  return logs;
}

function taoClientGia() {
  return {
    gia: true,
    async get(path, query) {
      const tat = sinhLog(Number(query.start_time), Number(query.end_time), !path.includes(DUONG_DAN_MO));
      const size = Number(query.page_size) || 50;
      const trang = Number(query.page_no) || 1;
      return { logs: tat.slice((trang - 1) * size, trang * size), total: tat.length };
    },
  };
}

module.exports = { taoClientGia, MAU_NGAY };

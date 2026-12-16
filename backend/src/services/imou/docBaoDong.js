/**
 * Đọc tin báo động (phát hiện chuyển động) của camera Imou và tải ảnh chụp kèm theo.
 *
 * [CHƯA KIỂM CHỨNG]
 *   - Lệnh "getAlarmMessage", params: deviceId, channelId, beginTime, endTime
 *     ("yyyy-MM-dd HH:mm:ss", giờ VN), count (≤ 30), nextAlarmId ("-1" là trang đầu)
 *   - Kết quả: data.alarms[] với alarmId, type, name, time (giây hoặc ms) / localDate,
 *     picurlArray[] hoặc thumbUrl; data.nextAlarmId để đọc trang sau
 *   - Ảnh có thể bị mã hoá bằng mật khẩu thiết bị nếu bật "mã hoá hình ảnh" trong app Imou
 *     Life. Khi đó ảnh tải về không phải JPEG/PNG và sự kiện được ghi "không có ảnh".
 */
const LENH_BAO_DONG = 'getAlarmMessage';
const SO_BAN_GHI_MOI_TRANG = 30;
const ANH_TOI_DA_BYTE = 2 * 1024 * 1024;

const pad = (n) => String(n).padStart(2, '0');
/** ms → "yyyy-MM-dd HH:mm:ss" theo giờ Việt Nam (UTC+7, không đổi giờ). */
function gioVNChuoi(ms) {
  const d = new Date(ms + 7 * 3600e3);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}
/** "yyyy-MM-dd HH:mm:ss" giờ VN → ms */
function chuoiVNRaMs(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - 7 * 3600e3;
}

function veMs(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n;
}

/** Chuẩn hoá 1 tin báo động → { maGoc, thoiGianMs, loaiGoc, anhUrl } hoặc null nếu thiếu thời gian. */
function chuanHoaBaoDong(a) {
  if (!a || typeof a !== 'object') return null;
  const thoiGianMs = veMs(a.time) ?? chuoiVNRaMs(a.localDate);
  if (!thoiGianMs) return null;
  const anh = Array.isArray(a.picurlArray) && a.picurlArray.length ? a.picurlArray[0] : (a.thumbUrl || a.picUrl || null);
  return {
    maGoc: String(a.alarmId ?? a.id ?? `${thoiGianMs}|${a.type ?? ''}`),
    thoiGianMs,
    loaiGoc: a.type != null ? String(a.type) : (a.name ? String(a.name).slice(0, 50) : null),
    anhUrl: typeof anh === 'string' && /^https:\/\//i.test(anh) ? anh : null,
  };
}

/**
 * Đọc báo động trong [startMs, endMs], tối đa soTrangToiDa trang.
 * @returns {Promise<{maGoc, thoiGianMs, loaiGoc, anhUrl}[]>}
 */
async function docBaoDong(client, { deviceId, kenh = '0', startMs, endMs, soTrangToiDa = 5 }) {
  const kq = [];
  let tiep = '-1';
  for (let trang = 0; trang < soTrangToiDa; trang += 1) {
    const d = await client.goi(LENH_BAO_DONG, {
      deviceId, channelId: String(kenh), beginTime: gioVNChuoi(startMs), endTime: gioVNChuoi(endMs),
      count: SO_BAN_GHI_MOI_TRANG, nextAlarmId: tiep,
    });
    const ds = Array.isArray(d.alarms) ? d.alarms : Array.isArray(d.list) ? d.list : [];
    for (const a of ds) {
      const e = chuanHoaBaoDong(a);
      if (e && e.thoiGianMs >= startMs && e.thoiGianMs <= endMs) kq.push(e);
    }
    const sau = d.nextAlarmId != null ? String(d.nextAlarmId) : null;
    if (!ds.length || ds.length < SO_BAN_GHI_MOI_TRANG || !sau || sau === '-1' || sau === tiep) break;
    tiep = sau;
  }
  return kq;
}

/** Nhận diện kiểu ảnh từ mấy byte đầu. */
function kieuAnh(buf) {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  return null;
}

/** Tải ảnh chụp (chỉ https, ≤ 2MB, phải là JPEG/PNG). Lỗi → null. */
async function taiAnh(url, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  if (!url || !/^https:\/\//i.test(url)) return null;
  const ctrl = new AbortController();
  const hen = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > ANH_TOI_DA_BYTE) return null;
    const kieu = kieuAnh(buf);
    return kieu ? { buf, kieu } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(hen);
  }
}

module.exports = { docBaoDong, chuanHoaBaoDong, taiAnh, kieuAnh, gioVNChuoi, chuoiVNRaMs, LENH_BAO_DONG, ANH_TOI_DA_BYTE };

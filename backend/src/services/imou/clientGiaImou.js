/**
 * Client Imou GIẢ cho IMOU_MOCK=1: sinh báo động chuyển động có quy luật mỗi ngày (giờ VN),
 * ảnh chụp là vài byte giả mang nhãn để bộ nhận diện giả (NHAN_DIEN_MAT=gia) phân biệt.
 * Không bao giờ dùng trên production.
 */
const { gioVNChuoi, chuoiVNRaMs, LENH_BAO_DONG } = require('./docBaoDong');

// [giờ, phút, nhãn ảnh]
const MAU_NGAY = [
  [6, 45, 'mat-1'], [6, 50, 'mat-2'],
  [10, 13, 'la-3'],          // người lạ nhưng có vân tay hợp lệ mở cổng lúc 10:12 → không báo
  [11, 20, 'la-1'],          // người lạ, không ai mở cổng → báo
  [14, 30, 'khong-mat'],     // có chuyển động, không thấy mặt
  [17, 40, 'mat-1'],
  [21, 40, 'la-2'],          // vân tay số 9 (chưa gán) mở cổng → vẫn báo
];

/** Ảnh giả: đầu JPEG + nhãn. */
function anhGia(nhan) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`ANH-GIA:${nhan}`)]);
}
const URL_GIA = 'https://anh-gia.invalid/';

function taoClientGia() {
  return {
    laGia: true,
    async goi(lenh, params) {
      if (lenh !== LENH_BAO_DONG) return {};
      const tu = chuoiVNRaMs(params.beginTime);
      const den = chuoiVNRaMs(params.endTime);
      const tatCa = [];
      for (let ngay = Math.floor((tu + 7 * 3600e3) / 86400e3); ngay * 86400e3 - 7 * 3600e3 <= den; ngay += 1) {
        for (const [g, p, nhan] of MAU_NGAY) {
          const ms = ngay * 86400e3 - 7 * 3600e3 + (g * 60 + p) * 60e3;
          if (ms < tu || ms > den) continue;
          tatCa.push({
            alarmId: `${params.deviceId}-${ms}`, type: '1', name: 'Phát hiện chuyển động',
            localDate: gioVNChuoi(ms), picurlArray: [`${URL_GIA}${nhan}`],
          });
        }
      }
      const batDau = params.nextAlarmId === '-1' ? 0 : Number(params.nextAlarmId);
      const trang = tatCa.slice(batDau, batDau + params.count);
      const sau = batDau + params.count < tatCa.length ? String(batDau + params.count) : '-1';
      return { alarms: trang, nextAlarmId: sau };
    },
    /** Thay cho tải ảnh thật. */
    async taiAnh(url) {
      if (!url || !url.startsWith(URL_GIA)) return null;
      return { buf: anhGia(url.slice(URL_GIA.length)), kieu: 'image/jpeg' };
    },
  };
}

module.exports = { taoClientGia, anhGia, MAU_NGAY };

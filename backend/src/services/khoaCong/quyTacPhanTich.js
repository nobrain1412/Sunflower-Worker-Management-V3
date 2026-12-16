/**
 * Quy tắc phân tích log khoá cổng (hàm thuần, không đụng DB — dễ test).
 *
 * 1. Mở cổng trong giờ làm: công nhân đang làm mở cổng bằng vân tay của mình trong
 *    ca làm (trừ N phút đầu/cuối ca, ngày không làm, ngày nghỉ chung) → "cần kiểm tra".
 *    Đây KHÔNG phải kết luận: có thể là nghỉ giữa ca, nghỉ phép, đổi ca, ca đêm...
 * 2. Không nhận diện nhiều lần: ≥ soLan lần vân tay/thẻ/mật khẩu sai trong trongPhut
 *    phút trên cùng 1 khoá → "cần kiểm tra".
 */
const LECH_VN_MS = 7 * 3600 * 1000; // Việt Nam UTC+7, không có giờ mùa hè

function phutTuChuoi(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

// Ngày (YYYY-MM-DD), số phút trong ngày và thứ ISO (1 = thứ Hai … 7 = CN) theo giờ VN
function gioVN(ms) {
  const d = new Date(ms + LECH_VN_MS);
  const thu = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  return { ngay: d.toISOString().slice(0, 10), phut: d.getUTCHours() * 60 + d.getUTCMinutes(), thu };
}

/**
 * Lần mở cổng lúc ms có nằm trong ca không.
 * @param {number} ms
 * @param {{gio_bat_dau:string, gio_ket_thuc:string, ngay_trong_tuan:number[], phut_dem:number}} ca
 * @param {Set<string>} ngayNghi  các ngày nghỉ chung 'YYYY-MM-DD'
 */
function trongCa(ms, ca, ngayNghi = new Set()) {
  const bd = phutTuChuoi(ca.gio_bat_dau);
  let kt = phutTuChuoi(ca.gio_ket_thuc);
  if (kt <= bd) kt += 24 * 60; // ca qua đêm
  const dem = Number(ca.phut_dem) || 0;
  const thuLam = new Set((ca.ngay_trong_tuan || []).map(Number));
  const hienTai = gioVN(ms);
  // Thử 2 khả năng: ca bắt đầu hôm nay, hoặc ca đêm bắt đầu từ hôm qua
  for (const lui of [0, 1]) {
    const batDau = gioVN(ms - lui * 86400e3);
    const phut = hienTai.phut + lui * 24 * 60;
    if (phut <= bd + dem || phut >= kt - dem) continue;
    if (!thuLam.has(batDau.thu)) continue;
    if (ngayNghi.has(batDau.ngay)) continue;
    return true;
  }
  return false;
}

/**
 * Tìm các chuỗi "không nhận diện" dày đặc trên 1 khoá.
 * @param {{id:number, ms:number}[]} lanSai  sắp theo thời gian tăng dần
 * @param {{soLan:number, trongPhut:number}} nguong
 * @param {number|null} canhBaoCuoiMs  thời điểm cảnh báo cùng loại gần nhất đã có
 * @returns {{logId:number, soLan:number, ms:number}[]}
 */
function timChuoiSai(lanSai, { soLan, trongPhut }, canhBaoCuoiMs = null) {
  const cuaSo = trongPhut * 60 * 1000;
  const kq = [];
  let moc = canhBaoCuoiMs ?? -Infinity;
  let dau = 0;
  for (let cuoi = 0; cuoi < lanSai.length; cuoi++) {
    while (lanSai[cuoi].ms - lanSai[dau].ms > cuaSo) dau++;
    // Bỏ các lần sai đã nằm trong cảnh báo trước đó
    while (dau <= cuoi && lanSai[dau].ms <= moc) dau++;
    const n = cuoi - dau + 1;
    if (n >= soLan) {
      // Gom tiếp các lần sai sát nhau vào cùng 1 cảnh báo
      let ket = cuoi;
      while (ket + 1 < lanSai.length && lanSai[ket + 1].ms - lanSai[dau].ms <= cuaSo) ket++;
      kq.push({ logId: lanSai[ket].id, soLan: ket - dau + 1, ms: lanSai[ket].ms });
      moc = lanSai[ket].ms;
      cuoi = ket;
      dau = ket + 1;
    }
  }
  return kq;
}

module.exports = { trongCa, timChuoiSai, gioVN };

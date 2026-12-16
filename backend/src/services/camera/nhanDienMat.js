/**
 * Bộ nhận diện khuôn mặt CẮM ĐƯỢC. Chọn bằng NHAN_DIEN_MAT:
 *
 *   tat  (mặc định) Không nhận diện. Sự kiện camera ghi "tắt nhận diện", không báo người lạ.
 *   gia  Bộ giả để thử và chạy test: vector lấy từ mã băm của ảnh, ảnh có chữ "khong-mat"
 *        coi như không thấy mặt. Tự tắt khi NODE_ENV=production.
 *   http Gọi dịch vụ nhận diện riêng (tự host, VD bọc InsightFace / CompreFace) tại
 *        NHAN_DIEN_MAT_URL. Hợp đồng:
 *          POST {url}   Authorization: Bearer {NHAN_DIEN_MAT_KHOA} (nếu có)
 *          body  { "anh_base64": "...", "kieu": "image/jpeg" }
 *          trả   { "vector": [số thực ...] }  hoặc  { "khong_co_mat": true }
 *        Ảnh có nhiều mặt: dịch vụ trả mặt lớn nhất.
 *
 * Vì sao không nhúng thư viện vào app: mô hình nhận diện (onnx/tfjs) nặng vài chục đến vài
 * trăm MB và cần CPU, làm chậm build và tốn RAM trên Railway. Tách thành dịch vụ riêng để
 * bật/tắt và đổi mô hình mà không đụng app chính.
 *
 * So khớp làm ở app: độ giống cosine giữa vector ảnh camera và vector các mặt đã đăng ký,
 * lấy người giống nhất nếu ≥ NHAN_DIEN_MAT_NGUONG (mặc định 0.6).
 */
const crypto = require('crypto');
const { docCauHinhNhanDien } = require('../imou/cauHinhImou');

class LoiNhanDien extends Error {}

function chuanHoa(v) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n > 0 ? v.map((x) => x / n) : v;
}

function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0;
  let tich = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i += 1) { tich += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? tich / Math.sqrt(na * nb) : 0;
}

/**
 * @param {number[]} vector
 * @param {{cong_nhan_id:number, vector:number[]}[]} dangKy
 * @returns {{congNhanId:number|null, doGiong:number}}
 */
function soKhop(vector, dangKy, nguong) {
  let tot = { congNhanId: null, doGiong: 0 };
  for (const m of dangKy) {
    const d = cosine(vector, m.vector);
    if (d > tot.doGiong) tot = { congNhanId: m.cong_nhan_id, doGiong: d };
  }
  return tot.doGiong >= nguong ? tot : { congNhanId: null, doGiong: tot.doGiong };
}

function boGia() {
  return {
    ten: 'gia-v1',
    bat: true,
    async vector(buf) {
      if (buf.includes('khong-mat')) return null;
      const h = crypto.createHash('sha256').update(buf).digest();
      return chuanHoa(Array.from(h.subarray(0, 16), (b) => b - 127.5));
    },
  };
}

function boHttp(ch, fetchImpl = globalThis.fetch) {
  return {
    ten: 'http',
    bat: true,
    async vector(buf, kieu) {
      const ctrl = new AbortController();
      const hen = setTimeout(() => ctrl.abort(), ch.timeoutMs);
      try {
        const res = await fetchImpl(ch.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(ch.khoa ? { Authorization: `Bearer ${ch.khoa}` } : {}) },
          body: JSON.stringify({ anh_base64: buf.toString('base64'), kieu }),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new LoiNhanDien(`Dịch vụ nhận diện trả HTTP ${res.status}`);
        const j = await res.json();
        if (j?.khong_co_mat) return null;
        if (!Array.isArray(j?.vector) || !j.vector.length || !j.vector.every(Number.isFinite)) {
          throw new LoiNhanDien('Dịch vụ nhận diện không trả vector');
        }
        return j.vector.slice(0, 2048).map(Number);
      } catch (e) {
        if (e instanceof LoiNhanDien) throw e;
        throw new LoiNhanDien(e.name === 'AbortError' ? 'Dịch vụ nhận diện quá thời gian' : `Không gọi được dịch vụ nhận diện: ${e.message}`);
      } finally {
        clearTimeout(hen);
      }
    },
  };
}

function taoBoNhanDien(ch = docCauHinhNhanDien(), { fetchImpl } = {}) {
  if (ch.cheDo === 'gia') return boGia();
  if (ch.cheDo === 'http') return boHttp(ch, fetchImpl);
  return { ten: 'tat', bat: false, async vector() { return null; } };
}

/**
 * Quy tắc người lạ: có chuyển động, không khớp ai đã đăng ký, và trong ±cửa sổ phút
 * không có lần mở khoá hợp lệ (vân tay đã gán cho công nhân) ở khoá gắn với camera.
 * Không thấy mặt chỉ tính khi bật CAMERA_NGUOI_LA_KHONG_THAY_MAT.
 */
function laNguoiLa({ nhanDien, coMoKhoaHopLe, baoKhiKhongThayMat = false }) {
  if (coMoKhoaHopLe) return false;
  if (nhanDien === 'khong_khop') return true;
  return nhanDien === 'khong_co_mat' && baoKhiKhongThayMat;
}

module.exports = { taoBoNhanDien, soKhop, cosine, laNguoiLa, LoiNhanDien };

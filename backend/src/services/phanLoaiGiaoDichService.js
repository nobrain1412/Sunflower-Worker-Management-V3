/**
 * Nhập chi tiêu bằng câu nói → AI (Google Gemini) tách số tiền, loại Thu/Chi/Tiêu, danh mục.
 *
 * - Khoá API chỉ nằm ở biến môi trường server GEMINI_API_KEY. Không có khoá → tính năng tắt.
 * - GEMINI_MODEL đổi được model (mặc định gemini-3.1-flash-lite).
 * - Gửi kèm danh mục của user + vài khoản gần đây làm ví dụ để AI xếp theo thói quen.
 * - Kết quả AI luôn được kiểm lại ở đây (danh mục phải thuộc sổ user và đúng loại),
 *   và người dùng xác nhận trên màn hình trước khi lưu — AI không ghi thẳng vào sổ.
 */
const { homNayVN, congNgay } = require('../utils/gioVN');

const MODEL_MAC_DINH = 'gemini-3.1-flash-lite';
const LOAI = ['thu', 'chi', 'tieu'];

function daBat() {
  return Boolean(process.env.GEMINI_API_KEY);
}

const SCHEMA = {
  type: 'object',
  properties: {
    loai:        { type: 'string', enum: LOAI },
    so_tien:     { type: 'number' },
    danh_muc_id: { type: ['integer', 'null'] },
    ghi_chu:     { type: 'string' },
    ngay:        { type: ['string', 'null'] },
  },
  required: ['loai', 'so_tien', 'danh_muc_id', 'ghi_chu', 'ngay'],
};

function taoPrompt(cau, danhMuc, ganDay, homNay) {
  const dm = danhMuc.map((d) => `${d.id} | ${d.loai} | ${d.ten}`).join('\n');
  const vd = ganDay
    .map((g) => `- "${g.ghi_chu || ''}" → ${g.loai}, ${Number(g.so_tien)}đ, danh mục ${g.danh_muc_id ?? 'null'} (${g.danh_muc_ten ?? ''})`)
    .join('\n');
  return `Bạn là trợ lý ghi sổ chi tiêu bằng tiếng Việt. Hôm nay là ${homNay} (giờ Việt Nam).
Từ câu người dùng nói, hãy tách ra:
- loai: "thu" (tiền vào), "chi" (tiền đưa ra nhưng sẽ lấy lại được: cho mượn, ứng, trả hộ), "tieu" (tiền tiêu không lấy lại: ăn uống, xăng, mua sắm...).
- so_tien: số đồng VNĐ, số nguyên. "50k", "50 nghìn", "năm chục" = 50000; "1 triệu 2", "1tr2" = 1200000; "2 lít" = 200000 (tiếng lóng).
- danh_muc_id: id của danh mục phù hợp nhất CÙNG loại trong danh sách dưới; không có thì null.
- ghi_chu: mô tả ngắn gọn khoản đó (không lặp lại số tiền).
- ngay: "YYYY-MM-DD" nếu câu nói nhắc ngày (hôm qua, thứ hai...), không thì null.
Xếp theo thói quen trong các khoản gần đây nếu giống.

Danh mục (id | loại | tên):
${dm || '(chưa có)'}

Khoản gần đây:
${vd || '(chưa có)'}

Câu người dùng: """${cau}"""
Chỉ trả về JSON đúng schema.`;
}

// Lấy chuỗi JSON đầu tiên trong text (phòng khi model bọc trong ```json)
function tachJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

async function goiGemini(prompt, fetchImpl = fetch) {
  const model = process.env.GEMINI_MODEL || MODEL_MAC_DINH;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: SCHEMA } },
        },
      }),
      signal: ac.signal,
    });
    if (!res.ok) {
      const e = new Error(res.status === 429
        ? 'AI đang quá tải hoặc hết lượt miễn phí, thử lại sau ít phút'
        : 'AI không trả lời được, bạn nhập tay giúp mình nhé');
      e.statusCode = 502; e.code = 'AI_ERROR'; e.upstreamStatus = res.status;
      throw e;
    }
    const body = await res.json();
    const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
    return tachJson(text);
  } catch (err) {
    if (err.code === 'AI_ERROR') throw err;
    const e = new Error('Không gọi được AI, bạn nhập tay giúp mình nhé');
    e.statusCode = 502; e.code = 'AI_ERROR';
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Kiểm lại kết quả AI: chỉ giữ giá trị hợp lệ.
function chuanHoa(kq, danhMuc, homNay) {
  if (!kq || !LOAI.includes(kq.loai)) return null;
  const soTien = Math.round(Number(kq.so_tien));
  const dm = danhMuc.find((d) => d.id === Number(kq.danh_muc_id) && d.loai === kq.loai) || null;
  let ngay = homNay;
  if (typeof kq.ngay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(kq.ngay)) {
    // Chỉ nhận ngày trong 60 ngày trước tới hôm nay
    if (kq.ngay <= homNay && kq.ngay >= congNgay(homNay, -60)) ngay = kq.ngay;
  }
  return {
    loai: kq.loai,
    so_tien: Number.isFinite(soTien) && soTien > 0 ? soTien : null,
    danh_muc_id: dm ? dm.id : null,
    danh_muc_ten: dm ? dm.ten : null,
    ghi_chu: String(kq.ghi_chu || '').slice(0, 500),
    ngay,
  };
}

async function phanTich(cau, { danhMuc, ganDay }, fetchImpl) {
  const homNay = homNayVN();
  const kq = await goiGemini(taoPrompt(cau, danhMuc, ganDay, homNay), fetchImpl);
  const out = chuanHoa(kq, danhMuc, homNay);
  if (!out) {
    const e = new Error('AI chưa hiểu câu này, bạn nói lại rõ số tiền giúp mình');
    e.statusCode = 422; e.code = 'AI_KHONG_HIEU';
    throw e;
  }
  return out;
}

module.exports = { daBat, phanTich, chuanHoa, taoPrompt, tachJson };

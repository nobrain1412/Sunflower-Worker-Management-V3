/**
 * Thông báo đẩy (Web Push) lên điện thoại / máy tính đã bật thông báo.
 *
 * Cấu hình qua biến môi trường (KHÔNG commit khoá thật vào repo):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  — tạo 1 lần: npx web-push generate-vapid-keys
 *   VAPID_SUBJECT                        — mailto:email-cua-ban hoặc https://ten-mien
 * Thiếu một trong ba → tính năng tự tắt, các API trả lỗi rõ ràng thay vì gãy.
 */
const db = require('../utils/db');
const logger = require('../utils/logger');

let daCauHinh = null;
let webpush = null;

function cauHinh() {
  if (daCauHinh !== null) return daCauHinh;
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    logger.warn('Web push chưa cấu hình (thiếu VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT)');
    daCauHinh = false;
    return daCauHinh;
  }
  try {
    // Nạp thư viện chỉ khi có khoá: thiếu khoá thì app vẫn khởi động bình thường
    webpush = require('web-push');
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    daCauHinh = true;
  } catch (err) {
    logger.error({ err: { message: err.message } }, 'Không bật được web push (khoá VAPID sai hoặc thiếu thư viện web-push), tính năng thông báo tắt');
    daCauHinh = false;
  }
  return daCauHinh;
}

function batChua() { return cauHinh(); }
function khoaCongKhai() { return cauHinh() ? process.env.VAPID_PUBLIC_KEY : null; }

async function luuDangKy(userId, { endpoint, keys }, userAgent = null) {
  // 1 endpoint = 1 trình duyệt trên 1 thiết bị. Đăng nhập tài khoản khác trên
  // cùng máy → chuyển thiết bị sang tài khoản mới.
  const result = await db.query(
    `INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, user_agent)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE
       SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent
     RETURNING id`,
    [userId, endpoint, keys.p256dh, keys.auth, userAgent],
  );
  return result.rows[0];
}

async function xoaDangKy(userId, endpoint) {
  await db.query(
    `DELETE FROM push_subscription WHERE user_id = $1 AND endpoint = $2`,
    [userId, endpoint],
  );
}

async function demThietBi(userId) {
  const r = await db.query(`SELECT COUNT(*)::int AS n FROM push_subscription WHERE user_id = $1`, [userId]);
  return r.rows[0].n;
}

// Gửi 1 payload tới danh sách subscription. Thiết bị đã gỡ/hết hạn (404/410) →
// xoá khỏi DB để lần sau không gửi nữa. Trả số thiết bị nhận thành công.
async function guiToiDanhSach(subs, payload) {
  if (!cauHinh() || subs.length === 0) return 0;
  const body = JSON.stringify(payload);
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        body,
        { TTL: 6 * 60 * 60, urgency: 'high' },
      );
      ok += 1;
      await db.query(`UPDATE push_subscription SET last_success_at = NOW() WHERE id = $1`, [s.id]);
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await db.query(`DELETE FROM push_subscription WHERE id = $1`, [s.id]);
      } else {
        logger.warn({ statusCode: err.statusCode, message: err.message }, 'Gửi web push thất bại');
      }
    }
  }));
  return ok;
}

async function guiChoUser(userId, payload) {
  const { rows } = await db.query(`SELECT * FROM push_subscription WHERE user_id = $1`, [userId]);
  return guiToiDanhSach(rows, payload);
}

// Gửi cho mọi tài khoản đang hoạt động dùng được module KTX (admin hoặc được cấp quyền)
async function guiChoNguoiQuanLyKtx(payload) {
  const { rows } = await db.query(
    `SELECT ps.*
       FROM push_subscription ps
       JOIN users u ON u.id = ps.user_id
      WHERE u.active = TRUE AND (u.vai_tro = 'admin' OR u.quyen_ktx = TRUE)`,
  );
  return guiToiDanhSach(rows, payload);
}

// Chỉ gửi cho admin đang hoạt động (VD cảnh báo camera, vốn chỉ admin xem được)
async function guiChoAdmin(payload) {
  const { rows } = await db.query(
    `SELECT ps.* FROM push_subscription ps JOIN users u ON u.id = ps.user_id
      WHERE u.active = TRUE AND u.vai_tro = 'admin'`,
  );
  return guiToiDanhSach(rows, payload);
}

module.exports = {
  batChua, khoaCongKhai, luuDangKy, xoaDangKy, demThietBi, guiChoUser, guiChoNguoiQuanLyKtx, guiChoAdmin,
};

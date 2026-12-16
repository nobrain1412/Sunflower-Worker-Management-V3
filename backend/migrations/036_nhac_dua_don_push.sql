-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  Migration 036: danh sách nhắc đưa đi phỏng vấn + thông báo đẩy   ║
-- ║  - nhac_dua_don: ai cần đưa đi (phỏng vấn) vào ngày nào           ║
-- ║  - push_subscription: thiết bị đã bật thông báo (web push)         ║
-- ║  - nhac_dua_don_da_gui: mỗi ngày chỉ gửi nhắc buổi sáng 1 lần      ║
-- ║  Additive — không đụng dữ liệu cũ.                                ║
-- ╚══════════════════════════════════════════════════════════════════╝
BEGIN;

CREATE TABLE IF NOT EXISTS nhac_dua_don (
  id            SERIAL PRIMARY KEY,
  cong_nhan_id  INT NOT NULL REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  loai          VARCHAR(20) NOT NULL DEFAULT 'phong_van'
                CHECK (loai IN ('phong_van', 'dua_don')),
  ngay          DATE NOT NULL,
  -- Công ty đưa đi phỏng vấn. NULL → hiển thị công ty đang gán trên hồ sơ.
  cong_ty_id    INT REFERENCES cong_ty(id) ON DELETE RESTRICT,
  trang_thai    VARCHAR(20) NOT NULL DEFAULT 'cho'
                CHECK (trang_thai IN ('cho', 'da_dua', 'huy')),
  nguon         VARCHAR(20) NOT NULL DEFAULT 'thu_cong'
                CHECK (nguon IN ('xep_phong', 'thu_cong')),
  ghi_chu       TEXT,
  created_by    INT REFERENCES users(id) ON DELETE RESTRICT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cong_nhan_id, loai, ngay)
);
CREATE INDEX IF NOT EXISTS idx_nhac_dua_don_ngay ON nhac_dua_don(ngay, trang_thai);
CREATE TRIGGER trg_nhac_dua_don_updated_at BEFORE UPDATE ON nhac_dua_don
  FOR EACH ROW EXECUTE FUNCTION fn_update_updated_at();

CREATE TABLE IF NOT EXISTS push_subscription (
  id               SERIAL PRIMARY KEY,
  user_id          INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  endpoint         TEXT NOT NULL UNIQUE,
  p256dh           TEXT NOT NULL,
  auth             TEXT NOT NULL,
  user_agent       TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_success_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_subscription_user ON push_subscription(user_id);

CREATE TABLE IF NOT EXISTS nhac_dua_don_da_gui (
  ngay         DATE PRIMARY KEY,
  so_nguoi     INT NOT NULL DEFAULT 0,
  so_thiet_bi  INT NOT NULL DEFAULT 0,
  gui_luc      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;

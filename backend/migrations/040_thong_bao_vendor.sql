-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  Migration 040: thông báo cho vendor và quản lý                   ║
-- ║  - thong_bao: hộp thư thông báo của từng tài khoản (kèm danh sách ║
-- ║    công nhân, vì thông báo đẩy trên điện thoại chỉ hiện vài dòng) ║
-- ║  - dot_tra_dong_phuc: mỗi lần admin tải danh sách trả đồng phục   ║
-- ║  - cong_nhan.ngay_tra_dong_phuc: ngày ghi nhận đã trả             ║
-- ║  Additive — không đụng dữ liệu cũ.                                ║
-- ╚══════════════════════════════════════════════════════════════════╝
BEGIN;

CREATE TABLE IF NOT EXISTS thong_bao (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  loai        VARCHAR(30) NOT NULL
              CHECK (loai IN ('nghi_viec', 'bang_van_tay', 'tra_dong_phuc')),
  tieu_de     VARCHAR(200) NOT NULL,
  noi_dung    TEXT NOT NULL,
  url         VARCHAR(300),
  -- Khoá chống gửi trùng (VD tải lại cùng bảng vân tay trong vài phút)
  khoa        VARCHAR(200),
  du_lieu     JSONB NOT NULL DEFAULT '{}'::jsonb,
  so_thiet_bi INT NOT NULL DEFAULT 0,
  da_doc_at   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_thong_bao_user_time ON thong_bao(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_thong_bao_chua_doc  ON thong_bao(user_id) WHERE da_doc_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_thong_bao_khoa      ON thong_bao(user_id, khoa, created_at DESC) WHERE khoa IS NOT NULL;

CREATE TABLE IF NOT EXISTS dot_tra_dong_phuc (
  id            SERIAL PRIMARY KEY,
  ten_file      VARCHAR(300),
  so_dong       INT NOT NULL DEFAULT 0,
  so_khop       INT NOT NULL DEFAULT 0,
  so_moi_tra    INT NOT NULL DEFAULT 0,
  so_nguoi_nhan INT NOT NULL DEFAULT 0,
  created_by    INT REFERENCES users(id) ON DELETE RESTRICT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE cong_nhan ADD COLUMN IF NOT EXISTS ngay_tra_dong_phuc DATE;

COMMIT;

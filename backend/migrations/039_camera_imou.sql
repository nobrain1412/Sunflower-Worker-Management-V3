-- ============================================================
-- 039: Camera Imou ở cổng + đăng ký khuôn mặt (có đồng ý bằng văn bản)
--       + cảnh báo "người lạ, cần kiểm tra"
-- Quyền riêng tư:
--   * Chỉ lưu ảnh mặt khi công nhân còn bản đồng ý (camera_dong_y.rut_luc IS NULL).
--   * Ảnh mặt + vector bị XOÁ HẲN (không xoá mềm) khi rút đồng ý hoặc nghỉ việc.
--   * Ảnh chụp từ camera chỉ giữ CAMERA_GIU_ANH_NGAY ngày rồi xoá phần ảnh.
-- ============================================================

CREATE TABLE IF NOT EXISTS camera (
  id               SERIAL PRIMARY KEY,
  ten              VARCHAR(100) NOT NULL,
  dia_chi          VARCHAR(500),
  imou_device_id   VARCHAR(64),
  kenh             VARCHAR(10)  NOT NULL DEFAULT '0',
  khoa_cong_id     INTEGER REFERENCES khoa_cong(id) ON DELETE RESTRICT,
  dang_hoat_dong   BOOLEAN NOT NULL DEFAULT TRUE,
  dong_bo_den      TIMESTAMPTZ,
  lan_dong_bo_luc  TIMESTAMPTZ,
  ket_qua_dong_bo  VARCHAR(10) CHECK (ket_qua_dong_bo IN ('ok', 'loi')),
  loi_dong_bo      VARCHAR(500),
  so_ban_ghi_moi   INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at       TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_camera_device
  ON camera(imou_device_id, kenh) WHERE deleted_at IS NULL AND imou_device_id IS NOT NULL;
DROP TRIGGER IF EXISTS trg_camera_updated ON camera;
CREATE TRIGGER trg_camera_updated BEFORE UPDATE ON camera
  FOR EACH ROW EXECUTE FUNCTION fn_update_updated_at();

-- Bản đồng ý của công nhân cho việc lưu ảnh khuôn mặt
CREATE TABLE IF NOT EXISTS camera_dong_y (
  id             SERIAL PRIMARY KEY,
  cong_nhan_id   INTEGER NOT NULL REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  ngay_dong_y    DATE NOT NULL,
  so_van_ban     VARCHAR(200) NOT NULL,          -- số / nơi cất bản giấy đã ký
  ghi_chu        VARCHAR(500),
  ghi_nhan_boi   INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  rut_luc        TIMESTAMPTZ,                     -- thời điểm rút đồng ý / tự huỷ khi nghỉ việc
  rut_boi        INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  ly_do_rut      VARCHAR(30) CHECK (ly_do_rut IN ('rut_dong_y', 'nghi_viec')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_camera_dong_y_con_hieu_luc
  ON camera_dong_y(cong_nhan_id) WHERE rut_luc IS NULL;

-- Ảnh mặt đã cắt + vector của bộ nhận diện. Xoá hẳn khi hết đồng ý.
CREATE TABLE IF NOT EXISTS camera_khuon_mat (
  id             SERIAL PRIMARY KEY,
  cong_nhan_id   INTEGER NOT NULL REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  dong_y_id      INTEGER NOT NULL REFERENCES camera_dong_y(id) ON DELETE RESTRICT,
  anh            BYTEA NOT NULL,
  kieu_anh       VARCHAR(20) NOT NULL CHECK (kieu_anh IN ('image/jpeg', 'image/png')),
  vector         REAL[],
  mo_hinh        VARCHAR(50),
  nguon          VARCHAR(20) NOT NULL CHECK (nguon IN ('tai_len', 'anh_camera')),
  created_by     INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_camera_khuon_mat_cn ON camera_khuon_mat(cong_nhan_id);

-- Sự kiện chuyển động lấy từ Imou
CREATE TABLE IF NOT EXISTS camera_su_kien (
  id              SERIAL PRIMARY KEY,
  camera_id       INTEGER NOT NULL REFERENCES camera(id) ON DELETE RESTRICT,
  thoi_gian       TIMESTAMPTZ NOT NULL,
  ma_su_kien      VARCHAR(64) NOT NULL,
  loai_goc        VARCHAR(50),
  anh             BYTEA,
  kieu_anh        VARCHAR(20),
  nhan_dien       VARCHAR(20) NOT NULL DEFAULT 'chua_xu_ly'
                  CHECK (nhan_dien IN ('chua_xu_ly', 'khop', 'khong_khop', 'khong_co_mat', 'khong_co_anh', 'loi', 'tat')),
  cong_nhan_id    INTEGER REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  do_giong        REAL,
  anh_xoa_luc     TIMESTAMPTZ,
  -- Xét người lạ cần biết có ai mở khoá hợp lệ quanh lúc đó. Log khoá chỉ đồng bộ vài lần/ngày
  -- nên sự kiện chờ ('cho') tới khi log khoá đã phủ qua thời điểm này rồi mới xét.
  xet_nguoi_la    VARCHAR(10) NOT NULL DEFAULT 'khong_can'
                  CHECK (xet_nguoi_la IN ('khong_can', 'cho', 'da_xet')),
  nguon           VARCHAR(10) NOT NULL DEFAULT 'imou' CHECK (nguon IN ('imou', 'mock')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (camera_id, ma_su_kien)
);
CREATE INDEX IF NOT EXISTS idx_camera_su_kien_tg ON camera_su_kien(thoi_gian DESC);
CREATE INDEX IF NOT EXISTS idx_camera_su_kien_con_anh ON camera_su_kien(created_at) WHERE anh IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_camera_su_kien_cho_xet ON camera_su_kien(thoi_gian) WHERE xet_nguoi_la = 'cho';

-- Cảnh báo "người lạ, cần kiểm tra" (không phải kết luận)
CREATE TABLE IF NOT EXISTS camera_canh_bao (
  id             SERIAL PRIMARY KEY,
  su_kien_id     INTEGER NOT NULL UNIQUE REFERENCES camera_su_kien(id) ON DELETE RESTRICT,
  camera_id      INTEGER NOT NULL REFERENCES camera(id) ON DELETE RESTRICT,
  thoi_gian      TIMESTAMPTZ NOT NULL,
  trang_thai     VARCHAR(20) NOT NULL DEFAULT 'can_kiem_tra'
                 CHECK (trang_thai IN ('can_kiem_tra', 'nguoi_quen', 'nguoi_la')),
  ghi_chu        VARCHAR(500),
  xu_ly_boi      INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  xu_ly_luc      TIMESTAMPTZ,
  da_thong_bao   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_camera_canh_bao_tt ON camera_canh_bao(trang_thai, thoi_gian DESC);

-- Đếm số lần gọi API Imou theo tháng (gói miễn phí có hạn mức)
CREATE TABLE IF NOT EXISTS camera_goi_api (
  thang       CHAR(7) PRIMARY KEY,
  so_lan      INTEGER NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

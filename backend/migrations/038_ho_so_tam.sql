-- 038: Hồ sơ tạm cho người mới đến KTX chưa có trong hệ thống.
-- Chỉ cần họ tên và giường. Sau này khi người đó có hồ sơ thật thì "gán" hồ sơ tạm
-- vào hồ sơ thật: các lượt ở KTX chuyển sang hồ sơ thật và hồ sơ tạm bị ẩn (xoá mềm).
-- Hồ sơ tạm không hiện ở danh sách công nhân và các số liệu dashboard.
-- ADD COLUMN có giá trị mặc định hằng số chỉ sửa metadata, không khoá bảng lâu.
BEGIN;

ALTER TABLE cong_nhan
  ADD COLUMN IF NOT EXISTS ho_so_tam BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_cong_nhan_ho_so_tam
  ON cong_nhan(id) WHERE ho_so_tam AND deleted_at IS NULL;

COMMIT;

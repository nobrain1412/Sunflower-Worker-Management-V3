// Ảnh camera / ảnh mặt tải qua API (có token), hiện khi cần. Ảnh hết hạn giữ thì báo "ảnh đã xoá".
import { useState } from 'react';
import { useAnhSuKien, useAnhKhuonMat } from '../../hooks/useCamera';

const khung = (c) => ({
  width: c, height: c, borderRadius: 8, objectFit: 'cover', background: 'var(--bg2)',
  border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center',
  fontSize: 10, color: 'var(--text3)', textAlign: 'center',
});

export function AnhSuKien({ id, kichThuoc = 120, tieuDe, onChon }) {
  const { data, isLoading, isError } = useAnhSuKien(id);
  const src = data?.data?.data_url;
  if (isLoading) return <div style={khung(kichThuoc)}>Đang tải</div>;
  if (isError || !src) return <div style={khung(kichThuoc)}>Ảnh đã xoá</div>;
  const img = <img src={src} alt={tieuDe || 'Ảnh camera'} title={tieuDe} style={khung(kichThuoc)} />;
  return onChon ? <button type="button" onClick={() => onChon(src)} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer' }}>{img}</button> : img;
}

export function AnhMat({ id, kichThuoc = 72 }) {
  const { data, isError } = useAnhKhuonMat(id);
  const src = data?.data?.data_url;
  if (isError) return <div style={khung(kichThuoc)}>Lỗi ảnh</div>;
  return src ? <img src={src} alt="Ảnh mặt đã đăng ký" style={khung(kichThuoc)} /> : <div style={khung(kichThuoc)} />;
}

// Bấm mới tải ảnh (danh sách dài không tải hết ảnh một lúc)
export function NutXemAnh({ id, kichThuoc = 160 }) {
  const [mo, setMo] = useState(false);
  if (!mo) return <button className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setMo(true)}>Xem ảnh</button>;
  return <AnhSuKien id={id} kichThuoc={kichThuoc} />;
}

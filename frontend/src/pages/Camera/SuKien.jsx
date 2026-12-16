// Sự kiện chuyển động từ camera + kết quả nhận diện. Ảnh chỉ còn trong số ngày giữ ảnh.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSuKienCamera, useCameraTrangThai } from '../../hooks/useCamera';
import { fmtNgayGio, homNayVN, Nhan, S } from '../KhoaCong/chung';
import { NutXemAnh } from './Anh';

export const NHAN_DIEN = {
  khop: ['Đã nhận ra', 'var(--green)'],
  khong_khop: ['Không khớp ai', 'var(--amber)'],
  khong_co_mat: ['Không thấy mặt', 'var(--text3)'],
  khong_co_anh: ['Không có ảnh', 'var(--text3)'],
  loi: ['Lỗi nhận diện', 'var(--red)'],
  tat: ['Chưa bật nhận diện', 'var(--text3)'],
  chua_xu_ly: ['Đang xử lý', 'var(--text3)'],
};
const LIMIT = 50;

export default function SuKien() {
  const [tu, setTu] = useState(homNayVN(-2));
  const [den, setDen] = useState(homNayVN());
  const [cameraId, setCameraId] = useState('');
  const [nhanDien, setNhanDien] = useState('');
  const [page, setPage] = useState(1);
  const { data: ttRes } = useCameraTrangThai();
  const { data, isLoading } = useSuKienCamera({
    tu, den, page, limit: LIMIT, camera_id: cameraId || undefined, nhan_dien: nhanDien || undefined,
  });
  const ds = data?.data ?? [];
  const tong = data?.meta?.total ?? 0;
  const doi = (fn) => (e) => { fn(e.target.value); setPage(1); };

  return (
    <div>
      <div style={{ ...S.card, ...S.row }}>
        <input type="date" className="form-input" style={{ width: 'auto' }} value={tu} onChange={doi(setTu)} />
        <input type="date" className="form-input" style={{ width: 'auto' }} value={den} onChange={doi(setDen)} />
        <select className="form-input" style={{ width: 'auto' }} value={cameraId} onChange={doi(setCameraId)}>
          <option value="">Mọi camera</option>
          {(ttRes?.data?.camera ?? []).map((c) => <option key={c.id} value={c.id}>{c.ten}</option>)}
        </select>
        <select className="form-input" style={{ width: 'auto' }} value={nhanDien} onChange={doi(setNhanDien)}>
          <option value="">Mọi kết quả</option>
          {Object.entries(NHAN_DIEN).map(([k, [ten]]) => <option key={k} value={k}>{ten}</option>)}
        </select>
      </div>
      {isLoading && <div style={S.note}>Đang tải...</div>}
      {!isLoading && !ds.length && <div style={S.note}>Không có sự kiện trong khoảng này.</div>}
      {ds.map((s) => {
        const [ten, mau] = NHAN_DIEN[s.nhan_dien] ?? [s.nhan_dien, 'var(--text3)'];
        return (
          <div key={s.id} style={{ ...S.card, display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{fmtNgayGio(s.thoi_gian)} · {s.camera_ten}</div>
              <div style={{ ...S.row, marginTop: 4 }}>
                <Nhan mau={mau}>{ten}</Nhan>
                {s.cong_nhan_id && <Link to={`/cong-nhan/${s.cong_nhan_id}`} style={{ fontSize: 13 }}>{s.ho_ten}</Link>}
                {s.do_giong != null && <span style={S.note}>giống {Math.round(s.do_giong * 100)}%</span>}
                {s.canh_bao_id && <Nhan mau="var(--red)">Người lạ</Nhan>}
              </div>
            </div>
            {s.co_anh ? <NutXemAnh id={s.id} /> : <span style={S.note}>{s.anh_xoa_luc ? 'Ảnh đã xoá (quá hạn)' : s.nhan_dien === 'khop' ? 'Không giữ ảnh người quen' : ''}</span>}
          </div>
        );
      })}
      {tong > LIMIT && (
        <div style={{ ...S.row, justifyContent: 'center' }}>
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
          <span style={S.note}>Trang {page}/{Math.ceil(tong / LIMIT)}</span>
          <button className="btn-ghost" disabled={page * LIMIT >= tong} onClick={() => setPage(page + 1)}>Sau</button>
        </div>
      )}
    </div>
  );
}

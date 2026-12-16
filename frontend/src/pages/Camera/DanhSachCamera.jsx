// Danh sách camera Imou: tên, địa chỉ, Device ID, kênh, gắn với khoá cổng nào (để xét vân tay hợp lệ).
import { useState } from 'react';
import { useCameraTrangThai, useLuuCamera, useXoaCamera } from '../../hooks/useCamera';
import { useKhoaCongTrangThai } from '../../hooks/useKhoaCong';
import { fmtNgayGio, S } from '../KhoaCong/chung';

const RONG = { ten: '', dia_chi: '', imou_device_id: '', kenh: '0', khoa_cong_id: '', dang_hoat_dong: true };

function FormCamera({ cam, onXong }) {
  const [f, setF] = useState(cam ? {
    ...RONG, ...cam, dia_chi: cam.dia_chi ?? '', imou_device_id: cam.imou_device_id ?? '', khoa_cong_id: cam.khoa_cong_id ?? '',
  } : RONG);
  const [err, setErr] = useState('');
  const luu = useLuuCamera();
  const { data: kRes } = useKhoaCongTrangThai();
  const dsKhoa = (kRes?.data?.khoa ?? []).filter((k) => k.dang_hoat_dong || k.id === f.khoa_cong_id);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function gui(e) {
    e.preventDefault(); setErr('');
    try {
      await luu.mutateAsync({
        id: cam?.id, ten: f.ten.trim(), dia_chi: f.dia_chi.trim() || null, imou_device_id: f.imou_device_id.trim(),
        kenh: String(f.kenh).trim() || '0', khoa_cong_id: f.khoa_cong_id ? Number(f.khoa_cong_id) : null, dang_hoat_dong: f.dang_hoat_dong,
      });
      onXong();
    } catch (e2) { setErr(e2?.message ?? 'Không lưu được'); }
  }

  return (
    <form onSubmit={gui} style={{ display: 'grid', gap: 8 }}>
      <input className="form-input" value={f.ten} onChange={set('ten')} placeholder="Tên camera (VD: Camera cổng KTX)" maxLength={100} />
      <input className="form-input" value={f.dia_chi} onChange={set('dia_chi')} placeholder="Địa chỉ / vị trí" maxLength={500} />
      <div style={S.row}>
        <input className="form-input" style={{ flex: 1, minWidth: 180, ...S.mono }} value={f.imou_device_id} onChange={set('imou_device_id')} placeholder="Device ID (số serial trên Imou)" maxLength={64} />
        <label style={S.note}>Kênh <input className="form-input" style={{ width: 60 }} value={f.kenh} onChange={set('kenh')} /></label>
      </div>
      <select className="form-input" value={f.khoa_cong_id} onChange={set('khoa_cong_id')}>
        <option value="">Không gắn khoá cổng</option>
        {dsKhoa.map((k) => <option key={k.id} value={k.id}>{k.ten}{k.dia_chi ? ` · ${k.dia_chi}` : ''}</option>)}
      </select>
      <label style={{ ...S.note, display: 'flex', gap: 6 }}><input type="checkbox" checked={f.dang_hoat_dong} onChange={set('dang_hoat_dong')} /> Đang dùng</label>
      <div style={S.row}>
        <button className="btn-primary" type="submit" disabled={luu.isPending}>Lưu camera</button>
        <button className="btn-ghost" type="button" onClick={onXong}>Huỷ</button>
      </div>
      {err && <div style={S.loi}>{err}</div>}
    </form>
  );
}

export default function DanhSachCamera() {
  const { data } = useCameraTrangThai();
  const xoa = useXoaCamera();
  const [sua, setSua] = useState(null);
  const ds = data?.data?.camera ?? [];
  return (
    <div>
      {sua === 'moi'
        ? <div style={S.card}><div style={S.title}>Thêm camera</div><FormCamera onXong={() => setSua(null)} /></div>
        : <button className="btn-primary" style={{ marginBottom: 10 }} onClick={() => setSua('moi')}>+ Thêm camera</button>}
      {!ds.length && <div style={S.note}>Chưa có camera nào.</div>}
      {ds.map((c) => (
        <div key={c.id} style={S.card}>
          {sua?.id === c.id ? <FormCamera cam={c} onXong={() => setSua(null)} /> : (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{c.ten}{!c.dang_hoat_dong && <span style={S.note}> (ngừng dùng)</span>}</div>
                <div style={S.note}>{c.dia_chi || 'Chưa có địa chỉ'}</div>
                <div style={S.note}>Device ID: <span style={S.mono}>{c.imou_device_id || 'chưa nhập'}</span> · kênh {c.kenh} · {c.khoa_ten ? `gắn ${c.khoa_ten}` : 'không gắn khoá'}</div>
                {c.lan_dong_bo_luc && (
                  <div style={{ ...S.note, color: c.ket_qua_dong_bo === 'loi' ? 'var(--red)' : 'var(--text2)' }}>
                    Đồng bộ {fmtNgayGio(c.lan_dong_bo_luc)}: {c.ket_qua_dong_bo === 'loi' ? c.loi_dong_bo : `${c.so_ban_ghi_moi} sự kiện mới`}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                <button className="btn-ghost" onClick={() => setSua(c)}>Sửa</button>
                <button className="btn-ghost" disabled={xoa.isPending} onClick={() => window.confirm(`Xoá camera “${c.ten}”?`) && xoa.mutate(c.id)}>Xoá</button>
              </div>
            </div>
          )}
        </div>
      ))}
      <div style={S.note}>
        Gắn camera với khoá cổng để không báo người lạ khi có người mở bằng vân tay đã gán quanh lúc đó.
        Device ID xem trong app Imou Life (Thiết bị → Cài đặt → Thông tin thiết bị) hoặc trên open.imoulife.com.
      </div>
    </div>
  );
}

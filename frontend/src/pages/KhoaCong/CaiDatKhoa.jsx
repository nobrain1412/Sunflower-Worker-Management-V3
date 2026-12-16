// Danh sách khoá cổng: tên, địa chỉ, Device ID Tuya, chiều vào/ra, KTX, có phân tích giờ làm không.
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useKhoaCongTrangThai, useLuuKhoa, useXoaKhoa } from '../../hooks/useKhoaCong';
import { useKtxList } from '../../hooks/useKtx';
import { fmtNgayGio, CHIEU, S } from './chung';

const RONG = { ten: '', dia_chi: '', tuya_device_id: '', chieu: 'vao', ktx_id: '', kiem_tra_gio_lam: true, dang_hoat_dong: true };

function FormKhoa({ khoa, onXong }) {
  const [f, setF] = useState(khoa ? {
    ...RONG, ...khoa, dia_chi: khoa.dia_chi ?? '', tuya_device_id: khoa.tuya_device_id ?? '', ktx_id: khoa.ktx_id ?? '',
  } : RONG);
  const [err, setErr] = useState('');
  const luu = useLuuKhoa();
  const { data: ktxRes } = useKtxList();
  const dsKtx = ktxRes?.data ?? [];
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function gui(e) {
    e.preventDefault();
    setErr('');
    try {
      await luu.mutateAsync({
        id: khoa?.id,
        ten: f.ten.trim(), dia_chi: f.dia_chi.trim() || null, tuya_device_id: f.tuya_device_id.trim(),
        chieu: f.chieu, ktx_id: f.ktx_id ? Number(f.ktx_id) : null,
        kiem_tra_gio_lam: f.kiem_tra_gio_lam, dang_hoat_dong: f.dang_hoat_dong,
      });
      onXong();
    } catch (e2) { setErr(e2?.message ?? 'Không lưu được'); }
  }

  return (
    <form onSubmit={gui} style={{ display: 'grid', gap: 8 }}>
      <input className="form-input" value={f.ten} onChange={set('ten')} placeholder="Tên khoá (VD: Cổng KTX Yên Phong)" maxLength={100} />
      <input className="form-input" value={f.dia_chi} onChange={set('dia_chi')} placeholder="Địa chỉ / vị trí đặt khoá" maxLength={500} />
      <input className="form-input" value={f.tuya_device_id} onChange={set('tuya_device_id')} placeholder="Device ID trên Tuya (để trống nếu chưa có)" maxLength={64} style={S.mono} />
      <div style={S.row}>
        <label style={S.note}>Mở bằng vân tay là
          <select className="form-input" style={{ width: 'auto', marginLeft: 6 }} value={f.chieu} onChange={set('chieu')}>
            <option value="vao">Vào</option><option value="ra">Ra</option><option value="khong_ro">Không rõ</option>
          </select>
        </label>
        <select className="form-input" style={{ width: 'auto' }} value={f.ktx_id} onChange={set('ktx_id')}>
          <option value="">Không gắn KTX</option>
          {dsKtx.map((k) => <option key={k.id} value={k.id}>{k.ten}</option>)}
        </select>
      </div>
      <label style={{ ...S.note, display: 'flex', gap: 6 }}>
        <input type="checkbox" checked={f.kiem_tra_gio_lam} onChange={set('kiem_tra_gio_lam')} />
        Báo “cần kiểm tra” khi công nhân mở khoá này trong giờ làm
      </label>
      <label style={{ ...S.note, display: 'flex', gap: 6 }}>
        <input type="checkbox" checked={f.dang_hoat_dong} onChange={set('dang_hoat_dong')} /> Đang dùng (tắt thì ngừng đồng bộ)
      </label>
      <div style={S.row}>
        <button className="btn-primary" type="submit" disabled={luu.isPending}>{luu.isPending ? 'Đang lưu...' : 'Lưu khoá'}</button>
        <button className="btn-ghost" type="button" onClick={onXong}>Huỷ</button>
      </div>
      {err && <div style={S.loi}>{err}</div>}
    </form>
  );
}

export default function CaiDatKhoa() {
  const { isAdmin } = useAuth();
  const { data } = useKhoaCongTrangThai();
  const xoa = useXoaKhoa();
  const [sua, setSua] = useState(null); // null | 'moi' | khoa
  const ds = data?.data?.khoa ?? [];

  async function xoaKhoa(k) {
    if (!window.confirm(`Xoá khoá “${k.ten}”? Lịch sử ra vào vẫn giữ lại.`)) return;
    try { await xoa.mutateAsync(k.id); } catch (e) { window.alert(e?.message ?? 'Không xoá được'); }
  }

  return (
    <div>
      {isAdmin && (sua === 'moi'
        ? <div style={S.card}><div style={S.title}>Thêm khoá</div><FormKhoa onXong={() => setSua(null)} /></div>
        : <button className="btn-primary" style={{ marginBottom: 10 }} onClick={() => setSua('moi')}>+ Thêm khoá</button>)}
      {!ds.length && <div style={S.note}>Chưa có khoá nào.</div>}
      {ds.map((k) => (
        <div key={k.id} style={S.card}>
          {sua?.id === k.id ? <FormKhoa khoa={k} onXong={() => setSua(null)} /> : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{k.ten}{!k.dang_hoat_dong && <span style={S.note}> (ngừng dùng)</span>}</div>
                  <div style={S.note}>{k.dia_chi || 'Chưa có địa chỉ'}{k.ktx_ten ? ` · ${k.ktx_ten}` : ''}</div>
                  <div style={S.note}>
                    Device ID: <span style={S.mono}>{k.tuya_device_id || 'chưa nhập'}</span> · vân tay = {CHIEU[k.chieu][0]}
                    {' '}· {k.so_van_tay} số đã gán · {k.kiem_tra_gio_lam ? 'có' : 'không'} phân tích giờ làm
                  </div>
                  {k.lan_dong_bo_luc && (
                    <div style={{ ...S.note, color: k.ket_qua_dong_bo === 'loi' ? 'var(--red)' : 'var(--text2)' }}>
                      Đồng bộ {fmtNgayGio(k.lan_dong_bo_luc)}: {k.ket_qua_dong_bo === 'loi' ? k.loi_dong_bo : `${k.so_ban_ghi_moi} lượt mới`}
                    </div>
                  )}
                </div>
                {isAdmin && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                    <button className="btn-ghost" onClick={() => setSua(k)}>Sửa</button>
                    <button className="btn-ghost" onClick={() => xoaKhoa(k)} disabled={xoa.isPending}>Xoá</button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ))}
      <div style={S.note}>Device ID xem trong Tuya Developer → Cloud → project → Devices, sau khi liên kết tài khoản app Smart Life / Tuya.</div>
    </div>
  );
}

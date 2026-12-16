// Giờ làm dùng để phân tích "mở cổng trong giờ làm": ca làm, gán ca theo công ty /
// công nhân (ưu tiên công nhân → công ty → ca mặc định), ngày nghỉ chung.
import { useState } from 'react';
import {
  useCaLamList, useLuuCa, useXoaCa, useApDungCaList, useGanCa, useBoGanCa,
  useNgayNghiList, useThemNgayNghi, useXoaNgayNghi,
} from '../../hooks/useKhoaCong';
import { useCongTyList } from '../../hooks/useCongNhan';
import { fmtNgay, ChonCongNhan, S } from './chung';

const THU = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [7, 'CN']];
const CA_RONG = { ten: '', gio_bat_dau: '08:00', gio_ket_thuc: '17:00', ngay_trong_tuan: [1, 2, 3, 4, 5, 6], phut_dem: 15, la_mac_dinh: false };

function FormCa({ ca, onXong }) {
  const [f, setF] = useState(ca ?? CA_RONG);
  const [err, setErr] = useState('');
  const luu = useLuuCa();
  const doiThu = (t) => setF({ ...f, ngay_trong_tuan: f.ngay_trong_tuan.includes(t) ? f.ngay_trong_tuan.filter((x) => x !== t) : [...f.ngay_trong_tuan, t].sort() });
  async function gui(e) {
    e.preventDefault(); setErr('');
    try { await luu.mutateAsync({ ...f, id: ca?.id, phut_dem: Number(f.phut_dem) || 0 }); onXong(); }
    catch (e2) { setErr(e2?.message ?? 'Không lưu được'); }
  }
  return (
    <form onSubmit={gui} style={{ display: 'grid', gap: 8 }}>
      <input className="form-input" value={f.ten} onChange={(e) => setF({ ...f, ten: e.target.value })} placeholder="Tên ca (VD: Ca ngày Samsung)" />
      <div style={S.row}>
        <input type="time" className="form-input" style={{ width: 'auto' }} value={f.gio_bat_dau} onChange={(e) => setF({ ...f, gio_bat_dau: e.target.value })} />
        <span style={S.note}>đến</span>
        <input type="time" className="form-input" style={{ width: 'auto' }} value={f.gio_ket_thuc} onChange={(e) => setF({ ...f, gio_ket_thuc: e.target.value })} />
        <label style={S.note}>bỏ qua <input type="number" min={0} max={180} className="form-input" style={{ width: 70 }} value={f.phut_dem} onChange={(e) => setF({ ...f, phut_dem: e.target.value })} /> phút đầu/cuối ca</label>
      </div>
      <div style={S.row}>
        {THU.map(([t, ten]) => (
          <button type="button" key={t} className={f.ngay_trong_tuan.includes(t) ? 'btn-primary' : 'btn-ghost'} onClick={() => doiThu(t)}>{ten}</button>
        ))}
      </div>
      <label style={{ ...S.note, display: 'flex', gap: 6 }}>
        <input type="checkbox" checked={f.la_mac_dinh} onChange={(e) => setF({ ...f, la_mac_dinh: e.target.checked })} /> Ca mặc định cho người chưa được gán ca
      </label>
      <div style={S.row}>
        <button className="btn-primary" type="submit" disabled={luu.isPending}>Lưu ca</button>
        <button className="btn-ghost" type="button" onClick={onXong}>Huỷ</button>
      </div>
      {err && <div style={S.loi}>{err}</div>}
    </form>
  );
}

function GanCa({ dsCa }) {
  const { data: apRes } = useApDungCaList();
  const { data: ctRes } = useCongTyList();
  const gan = useGanCa();
  const bo = useBoGanCa();
  const [doiTuong, setDoiTuong] = useState('cong_ty');
  const [congTyId, setCongTyId] = useState('');
  const [cn, setCn] = useState(null);
  const [caId, setCaId] = useState('');
  const [err, setErr] = useState('');
  const ds = apRes?.data ?? [];
  const dsCongTy = ctRes?.data ?? [];

  async function luu() {
    setErr('');
    try {
      await gan.mutateAsync({
        cong_ty_id: doiTuong === 'cong_ty' ? Number(congTyId) || null : null,
        cong_nhan_id: doiTuong === 'cong_nhan' ? cn?.id ?? null : null,
        ca_lam_id: caId === 'khong' ? null : Number(caId),
      });
      setCn(null); setCongTyId('');
    } catch (e) { setErr(e?.message ?? 'Không gán được'); }
  }

  return (
    <div style={S.card}>
      <div style={S.title}>Gán ca cho công ty / công nhân</div>
      <div style={{ ...S.row, marginBottom: 8 }}>
        <select className="form-input" style={{ width: 'auto' }} value={doiTuong} onChange={(e) => setDoiTuong(e.target.value)}>
          <option value="cong_ty">Công ty</option><option value="cong_nhan">Công nhân</option>
        </select>
        {doiTuong === 'cong_ty' && (
          <select className="form-input" style={{ width: 'auto' }} value={congTyId} onChange={(e) => setCongTyId(e.target.value)}>
            <option value="">— Chọn công ty —</option>
            {dsCongTy.map((c) => <option key={c.id} value={c.id}>{c.ten_cong_ty}</option>)}
          </select>
        )}
        <select className="form-input" style={{ width: 'auto' }} value={caId} onChange={(e) => setCaId(e.target.value)}>
          <option value="">— Chọn ca —</option>
          {dsCa.map((c) => <option key={c.id} value={c.id}>{c.ten}</option>)}
          <option value="khong">Không phân tích</option>
        </select>
        <button className="btn-primary" onClick={luu} disabled={gan.isPending || !caId}>Gán</button>
      </div>
      {doiTuong === 'cong_nhan' && <ChonCongNhan value={cn} onChon={setCn} />}
      {err && <div style={S.loi}>{err}</div>}
      {ds.map((a) => (
        <div key={a.id} style={{ ...S.row, justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: 13 }}>{a.cong_ty_id ? `Công ty ${a.ten_cong_ty}` : a.ho_ten} → <b>{a.ten_ca || 'Không phân tích'}</b></span>
          <button className="btn-ghost" onClick={() => bo.mutate(a.id)}>Bỏ</button>
        </div>
      ))}
    </div>
  );
}

function NgayNghi() {
  const { data } = useNgayNghiList();
  const them = useThemNgayNghi();
  const xoa = useXoaNgayNghi();
  const [ngay, setNgay] = useState('');
  const [ten, setTen] = useState('');
  const ds = data?.data ?? [];
  return (
    <div style={S.card}>
      <div style={S.title}>Ngày nghỉ chung (lễ, Tết, công ty cho nghỉ)</div>
      <div style={S.row}>
        <input type="date" className="form-input" style={{ width: 'auto' }} value={ngay} onChange={(e) => setNgay(e.target.value)} />
        <input className="form-input" style={{ width: 200 }} value={ten} onChange={(e) => setTen(e.target.value)} placeholder="Tên (VD: Tết Dương lịch)" />
        <button className="btn-ghost" disabled={!ngay || them.isPending} onClick={() => them.mutate({ ngay, ten: ten || null }, { onSuccess: () => { setNgay(''); setTen(''); } })}>Thêm</button>
      </div>
      {ds.map((d) => (
        <div key={d.id} style={{ ...S.row, justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: 13 }}>{fmtNgay(`${d.ngay}T12:00:00+07:00`)} {d.ten ? `· ${d.ten}` : ''}</span>
          <button className="btn-ghost" onClick={() => xoa.mutate(d.id)}>Xoá</button>
        </div>
      ))}
    </div>
  );
}

export default function CaiDatGioLam() {
  const { data } = useCaLamList();
  const xoa = useXoaCa();
  const [sua, setSua] = useState(null);
  const ds = data?.data ?? [];
  return (
    <div>
      <div style={{ ...S.note, marginBottom: 8 }}>
        Chỉ xét công nhân đang làm (nghỉ phép, nghỉ việc, mới vào thì bỏ qua) và khoá có bật phân tích.
        Thứ tự: ca gán cho công nhân → ca của công ty → ca mặc định.
      </div>
      <div style={S.card}>
        <div style={S.title}>Ca làm</div>
        {ds.map((c) => (sua?.id === c.id ? <FormCa key={c.id} ca={c} onXong={() => setSua(null)} /> : (
          <div key={c.id} style={{ ...S.row, justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--border)' }}>
            <span style={{ fontSize: 13 }}>
              <b>{c.ten}</b>{c.la_mac_dinh ? ' (mặc định)' : ''} · <span style={S.mono}>{c.gio_bat_dau}–{c.gio_ket_thuc}</span>
              <span style={S.note}> · {THU.filter(([t]) => c.ngay_trong_tuan.includes(t)).map(([, n]) => n).join(', ')} · bỏ {c.phut_dem} phút</span>
            </span>
            <span style={S.row}>
              <button className="btn-ghost" onClick={() => setSua(c)}>Sửa</button>
              <button className="btn-ghost" onClick={() => xoa.mutate(c.id, { onError: (e) => window.alert(e?.message) })}>Xoá</button>
            </span>
          </div>
        )))}
        {sua === 'moi' ? <FormCa onXong={() => setSua(null)} /> : <button className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setSua('moi')}>+ Thêm ca</button>}
      </div>
      <GanCa dsCa={ds} />
      <NgayNghi />
    </div>
  );
}

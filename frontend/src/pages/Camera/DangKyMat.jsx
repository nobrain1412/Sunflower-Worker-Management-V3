// Đăng ký khuôn mặt: ghi nhận bản đồng ý đã ký → thêm ảnh mặt (tải lên hoặc chọn ảnh camera, cắt sát mặt).
// Rút đồng ý thì mọi ảnh mặt của người đó bị xoá hẳn. Nghỉ việc cũng tự xoá.
import { useState } from 'react';
import {
  useDongYList, useGhiDongY, useRutDongY, useKhuonMatList, useThemKhuonMat, useXoaKhuonMat,
  useAnhCameraGanDay, useTinhLaiVector,
} from '../../hooks/useCamera';
import { ChonCongNhan, fmtNgay, fmtNgayGio, homNayVN, S } from '../KhoaCong/chung';
import CatAnh from './CatAnh';
import { AnhSuKien, AnhMat } from './Anh';

function FormDongY() {
  const [cn, setCn] = useState(null);
  const [ngay, setNgay] = useState(homNayVN());
  const [vanBan, setVanBan] = useState('');
  const [ghiChu, setGhiChu] = useState('');
  const [err, setErr] = useState('');
  const ghi = useGhiDongY();
  async function gui(e) {
    e.preventDefault(); setErr('');
    try {
      await ghi.mutateAsync({ cong_nhan_id: cn.id, ngay_dong_y: ngay, so_van_ban: vanBan.trim(), ghi_chu: ghiChu.trim() || null });
      setCn(null); setVanBan(''); setGhiChu('');
    } catch (e2) { setErr(e2?.message ?? 'Không lưu được'); }
  }
  return (
    <form onSubmit={gui} style={S.card}>
      <div style={S.title}>Ghi nhận bản đồng ý</div>
      <div style={{ ...S.note, marginBottom: 8 }}>
        Chỉ ghi khi công nhân đã ký bản đồng ý cho lưu ảnh khuôn mặt. Ghi số hoặc nơi cất bản giấy để tra lại khi cần.
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        <ChonCongNhan value={cn} onChon={setCn} />
        <div style={S.row}>
          <label style={S.note}>Ngày ký <input type="date" className="form-input" style={{ width: 'auto' }} value={ngay} onChange={(e) => setNgay(e.target.value)} /></label>
          <input className="form-input" style={{ flex: 1, minWidth: 200 }} value={vanBan} onChange={(e) => setVanBan(e.target.value)} placeholder="Số / nơi cất bản đồng ý (VD: Tủ hồ sơ KTX, bản số 12)" maxLength={200} />
        </div>
        <input className="form-input" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="Ghi chú (không bắt buộc)" maxLength={500} />
        <div><button className="btn-primary" type="submit" disabled={!cn || !vanBan.trim() || ghi.isPending}>Lưu bản đồng ý</button></div>
        {err && <div style={S.loi}>{err}</div>}
      </div>
    </form>
  );
}

function ThemAnh({ dongY, onXong }) {
  const [nguon, setNguon] = useState(null);       // 'tai_len' | 'anh_camera'
  const [src, setSrc] = useState(null);
  const [daCat, setDaCat] = useState(null);
  const [msg, setMsg] = useState('');
  const them = useThemKhuonMat();
  const { data: ganDay } = useAnhCameraGanDay(nguon === 'anh_camera' && !src);

  function chonFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setSrc(r.result);
    r.readAsDataURL(f);
  }
  async function luu() {
    setMsg('');
    try {
      const r = await them.mutateAsync({ cong_nhan_id: dongY.cong_nhan_id, anh_base64: daCat, nguon });
      setMsg(r?.message ?? 'Đã lưu');
      setSrc(null); setDaCat(null); setNguon(null);
    } catch (e) { setMsg(e?.message ?? 'Không lưu được'); }
  }

  return (
    <div style={{ ...S.card, background: 'var(--bg2)' }}>
      <div style={S.title}>Thêm ảnh mặt cho {dongY.ho_ten}</div>
      {!nguon && (
        <div style={S.row}>
          <button className="btn-ghost" onClick={() => setNguon('tai_len')}>Tải ảnh lên</button>
          <button className="btn-ghost" onClick={() => setNguon('anh_camera')}>Chọn ảnh camera</button>
          <button className="btn-ghost" onClick={onXong}>Đóng</button>
        </div>
      )}
      {nguon === 'tai_len' && !src && <input type="file" accept="image/*" onChange={chonFile} />}
      {nguon === 'anh_camera' && !src && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(ganDay?.data ?? []).map((s) => (
            <AnhSuKien key={s.id} id={s.id} kichThuoc={96} tieuDe={`${s.camera_ten} · ${fmtNgayGio(s.thoi_gian)}`} onChon={setSrc} />
          ))}
          {!(ganDay?.data ?? []).length && <div style={S.note}>Chưa có ảnh camera nào còn giữ.</div>}
        </div>
      )}
      {src && !daCat && <CatAnh src={src} onXong={setDaCat} onHuy={() => setSrc(null)} />}
      {daCat && (
        <div style={S.row}>
          <img src={daCat} alt="Mặt đã cắt" style={{ width: 96, height: 96, borderRadius: 8 }} />
          <button className="btn-primary" onClick={luu} disabled={them.isPending}>Lưu ảnh mặt</button>
          <button className="btn-ghost" onClick={() => setDaCat(null)}>Cắt lại</button>
        </div>
      )}
      {nguon && <button className="btn-ghost" style={{ marginTop: 8 }} onClick={() => { setNguon(null); setSrc(null); setDaCat(null); }}>Chọn nguồn khác</button>}
      {msg && <div style={{ ...S.note, marginTop: 6 }}>{msg}</div>}
    </div>
  );
}

export default function DangKyMat({ nhanDien }) {
  const { data: dyRes } = useDongYList();
  const { data: matRes } = useKhuonMatList();
  const rut = useRutDongY();
  const xoa = useXoaKhuonMat();
  const tinhLai = useTinhLaiVector();
  const [moThem, setMoThem] = useState(null);
  const [msg, setMsg] = useState('');
  const dsDongY = dyRes?.data ?? [];
  const dsMat = matRes?.data ?? [];
  const chuaVector = dsMat.filter((m) => !m.co_vector).length;

  async function rutDongY(d) {
    if (!window.confirm(`Rút đồng ý của ${d.ho_ten}? ${d.so_anh} ảnh mặt sẽ bị xoá hẳn, không khôi phục được.`)) return;
    try { const r = await rut.mutateAsync(d.cong_nhan_id); setMsg(r?.message ?? 'Đã rút'); } catch (e) { setMsg(e?.message ?? 'Không rút được'); }
  }

  return (
    <div>
      <FormDongY />
      {msg && <div style={{ ...S.note, marginBottom: 8 }}>{msg}</div>}
      {chuaVector > 0 && nhanDien?.che_do !== 'tat' && (
        <div style={{ ...S.card, ...S.row }}>
          <span style={S.note}>{chuaVector} ảnh chưa tính đặc trưng với bộ nhận diện hiện tại.</span>
          <button className="btn-ghost" disabled={tinhLai.isPending}
            onClick={() => tinhLai.mutate(undefined, { onSuccess: (r) => setMsg(r?.message), onError: (e) => setMsg(e?.message) })}>Tính lại</button>
        </div>
      )}
      {!dsDongY.length && <div style={S.note}>Chưa có bản đồng ý nào.</div>}
      {dsDongY.map((d) => {
        const conHieuLuc = !d.rut_luc;
        const mat = dsMat.filter((m) => m.cong_nhan_id === d.cong_nhan_id && conHieuLuc);
        return (
          <div key={d.id} style={{ ...S.card, opacity: conHieuLuc ? 1 : 0.6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{d.ho_ten}</div>
                <div style={S.note}>Ký {fmtNgay(`${d.ngay_dong_y}T12:00:00+07:00`)} · {d.so_van_ban}{d.nguoi_ghi_nhan ? ` · ghi bởi ${d.nguoi_ghi_nhan}` : ''}</div>
                {!conHieuLuc && <div style={S.note}>{d.ly_do_rut === 'nghi_viec' ? 'Tự huỷ do nghỉ việc' : 'Đã rút đồng ý'} {fmtNgayGio(d.rut_luc)}, ảnh mặt đã xoá</div>}
              </div>
              {conHieuLuc && (
                <div style={S.row}>
                  <button className="btn-ghost" onClick={() => setMoThem(d.id)}>Thêm ảnh mặt</button>
                  <button className="btn-ghost" onClick={() => rutDongY(d)} disabled={rut.isPending}>Rút đồng ý</button>
                </div>
              )}
            </div>
            {mat.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {mat.map((m) => (
                  <div key={m.id} style={{ textAlign: 'center' }}>
                    <AnhMat id={m.id} />
                    <div style={{ fontSize: 10, color: m.co_vector ? 'var(--text3)' : 'var(--amber)' }}>{m.co_vector ? m.nguon === 'anh_camera' ? 'ảnh camera' : 'tải lên' : 'chưa tính'}</div>
                    <button className="btn-ghost" style={{ fontSize: 11 }} onClick={() => window.confirm('Xoá ảnh mặt này?') && xoa.mutate(m.id)}>Xoá</button>
                  </div>
                ))}
              </div>
            )}
            {moThem === d.id && <ThemAnh dongY={d} onXong={() => setMoThem(null)} />}
          </div>
        );
      })}
    </div>
  );
}

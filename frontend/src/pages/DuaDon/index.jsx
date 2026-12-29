// Lịch đưa đi phỏng vấn: người vừa được xếp phòng KTX tự vào danh sách ngày hôm sau.
// Mỗi sáng máy chủ gửi thông báo lên điện thoại: ai, ở phòng nào, phỏng vấn công ty nào.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDuaDonList, useThemDuaDon, useThemNguoiMoiDuaDon, useCapNhatDuaDon, usePushTrangThai, useGuiThu, useGuiNgay } from '../../hooks/useDuaDon';
import { useCongTyList } from '../../hooks/useCongNhan';
import { useTimNhanh } from '../../hooks/useKtx';
import { hoTroThongBao, laIphoneChuaCaiApp, dangKyHienTai, batThongBao, tatThongBao } from '../../utils/webPush';

const fmtNgay = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
function ngayVN(offset = 0) {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}
const congNgay = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const TRANG_THAI = { cho: ['Chờ đưa', 'var(--amber)'], da_dua: ['Đã đưa', 'var(--green)'], huy: ['Đã huỷ', 'var(--text3)'] };

function choO(r) {
  if (r.ten_phong) return `P.${r.ten_phong} (${r.ktx_ten})`;
  if (r.phong_tro_ten) return `Phòng trọ ${r.phong_tro_ten}`;
  return 'Chưa có phòng';
}

function ThongBaoPanel() {
  const { data: ttRes, refetch } = usePushTrangThai();
  const tt = ttRes?.data;
  const guiThu = useGuiThu();
  const guiNgay = useGuiNgay();
  const [daBat, setDaBat] = useState(false);
  const [dangXuLy, setDangXuLy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => { dangKyHienTai().then((s) => setDaBat(!!s)).catch(() => {}); }, []);

  async function bat() {
    setMsg(''); setDangXuLy(true);
    try { await batThongBao(tt?.vapid_public_key); setDaBat(true); refetch(); setMsg('Đã bật thông báo trên máy này.'); }
    catch (e) { setMsg(e?.message ?? 'Không bật được thông báo'); }
    finally { setDangXuLy(false); }
  }
  async function tat() {
    setMsg(''); setDangXuLy(true);
    try { await tatThongBao(); setDaBat(false); refetch(); setMsg('Đã tắt thông báo trên máy này.'); }
    catch (e) { setMsg(e?.message ?? 'Không tắt được thông báo'); }
    finally { setDangXuLy(false); }
  }
  async function chay(mut) {
    setMsg('');
    try { const r = await mut.mutateAsync(); setMsg(r?.message ?? 'Đã gửi'); }
    catch (e) { setMsg(e?.message ?? 'Không gửi được'); }
  }

  return (
    <div style={S.card}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>Thông báo buổi sáng</div>
      {tt && !tt.bat && (
        <div style={S.note}>Máy chủ chưa cấu hình thông báo đẩy (thiếu khoá VAPID). Danh sách vẫn dùng được bình thường.</div>
      )}
      {tt?.bat && (
        <div style={S.note}>
          Gửi lúc {tt.gio_gui === 'off' ? '(đang tắt)' : tt.gio_gui} mỗi sáng tới {tt.so_thiet_bi} thiết bị của bạn.
        </div>
      )}
      {!hoTroThongBao() && <div style={S.note}>Trình duyệt này không nhận được thông báo đẩy.</div>}
      {hoTroThongBao() && laIphoneChuaCaiApp() && (
        <div style={S.note}>Trên iPhone (iOS 16.4 trở lên): bấm nút Chia sẻ → “Thêm vào MH chính”, mở app từ màn hình chính rồi bật thông báo.</div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        {tt?.bat && hoTroThongBao() && (daBat
          ? <button className="btn-ghost" onClick={tat} disabled={dangXuLy}>Tắt trên máy này</button>
          : <button className="btn-primary" onClick={bat} disabled={dangXuLy}>{dangXuLy ? 'Đang bật...' : 'Bật thông báo'}</button>)}
        {tt?.bat && daBat && <button className="btn-ghost" onClick={() => chay(guiThu)} disabled={guiThu.isPending}>Gửi thử</button>}
        {tt?.bat && <button className="btn-ghost" onClick={() => chay(guiNgay)} disabled={guiNgay.isPending}>Gửi danh sách hôm nay</button>}
      </div>
      {msg && <div style={{ ...S.note, marginTop: 8, color: 'var(--text1)' }}>{msg}</div>}
    </div>
  );
}

// Gợi ý điền sẵn họ tên từ ô tìm (bỏ qua khi người dùng đang gõ số CCCD/SĐT)
function goiYTen(q) {
  const t = (q || '').trim();
  return t.length >= 2 && !/^[\d\s.+-]+$/.test(t) ? t : '';
}

function NguoiMoi({ ngay, tenGoiY, onXong, onHuy }) {
  const themMoi = useThemNguoiMoiDuaDon();
  const [ten, setTen] = useState(tenGoiY || '');
  const [sdt, setSdt] = useState('');
  const [err, setErr] = useState('');
  async function luu() {
    setErr('');
    const hoTen = ten.trim();
    if (hoTen.length < 2) { setErr('Nhập họ tên (ít nhất 2 ký tự)'); return; }
    try {
      await themMoi.mutateAsync({ ho_ten: hoTen, so_dien_thoai: sdt.trim() || null, ngay });
      onXong();
    } catch (e) { setErr(e?.message ?? 'Không thêm được'); }
  }
  return (
    <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
      <b>Người mới chưa có trong hệ thống</b>
      <div style={{ ...S.note, margin: '4px 0 8px' }}>Lưu thành hồ sơ tạm. Khi người này có hồ sơ thật, vào KTX → Vào/ra nhanh, tìm tên rồi bấm “Gán vào hồ sơ”.</div>
      <div style={{ display: 'grid', gap: 8 }}>
        <input className="form-input" placeholder="Họ tên *" value={ten} onChange={(e) => setTen(e.target.value)} style={{ fontSize: 16 }} />
        <input className="form-input" inputMode="tel" placeholder="Số điện thoại (không bắt buộc)" value={sdt} onChange={(e) => setSdt(e.target.value)} style={{ fontSize: 16 }} />
      </div>
      {err && <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <button className="btn-primary" onClick={luu} disabled={themMoi.isPending}>{themMoi.isPending ? 'Đang thêm...' : `Thêm vào ngày ${fmtNgay(ngay)}`}</button>
        <button className="btn-ghost" onClick={onHuy}>Huỷ</button>
      </div>
    </div>
  );
}

function ThemNguoi({ ngay, onClose }) {
  const [q, setQ] = useState('');
  const [moi, setMoi] = useState(null); // null | tên gợi ý điền sẵn
  const { data, isFetching } = useTimNhanh(q);
  const them = useThemDuaDon();
  const [err, setErr] = useState('');
  const ds = data?.data ?? [];
  async function chon(cn) {
    setErr('');
    try { await them.mutateAsync({ cong_nhan_id: cn.id, ngay }); onClose(); }
    catch (e) { setErr(e?.message ?? 'Không thêm được'); }
  }
  return (
    <div style={S.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <b>Thêm người ngày {fmtNgay(ngay)}</b>
        <button className="btn-ghost" onClick={onClose}>Đóng</button>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="form-input" autoFocus placeholder="Tên, CCCD hoặc số điện thoại" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <button className="btn-primary" style={{ whiteSpace: 'nowrap' }} onClick={() => setMoi(goiYTen(q))}>+ Người mới</button>
      </div>
      {moi !== null && <NguoiMoi key={moi} ngay={ngay} tenGoiY={moi} onXong={onClose} onHuy={() => setMoi(null)} />}
      {isFetching && <div style={S.note}>Đang tìm...</div>}
      {moi === null && !isFetching && q.trim().length >= 2 && ds.length === 0 && (
        <div style={S.note}>Không thấy ai. Bấm “+ Người mới” để thêm người chưa có trong hệ thống.</div>
      )}
      {ds.map((cn) => (
        <button key={cn.id} style={S.row} onClick={() => chon(cn)} disabled={them.isPending}>
          <span><b>{cn.ho_ten}</b>{cn.ho_so_tam && <span style={{ ...S.sub, color: 'var(--amber)' }}> Hồ sơ tạm</span>} <span style={S.sub}>{cn.so_dien_thoai || ''}</span></span>
          <span style={S.sub}>{choO(cn)}</span>
        </button>
      ))}
      {err && <div style={{ color: 'var(--red)', fontSize: 12 }}>{err}</div>}
    </div>
  );
}

function TheNguoi({ r, congTyList }) {
  const capNhat = useCapNhatDuaDon();
  const [err, setErr] = useState('');
  const [nhanTT, mau] = TRANG_THAI[r.trang_thai] ?? TRANG_THAI.cho;
  async function doi(data) {
    setErr('');
    try { await capNhat.mutateAsync({ id: r.id, ...data }); } catch (e) { setErr(e?.message ?? 'Lỗi'); }
  }
  return (
    <div style={{ ...S.card, opacity: r.trang_thai === 'cho' ? 1 : 0.6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontWeight: 600 }}>{r.ho_ten}{r.ho_so_tam && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--amber)' }}>Hồ sơ tạm</span>}</div>
        <span style={{ fontSize: 12, color: mau }}>{nhanTT}</span>
      </div>
      <div style={S.sub}>{choO(r)}</div>
      {r.so_dien_thoai && <a href={`tel:${r.so_dien_thoai}`} style={{ fontSize: 13 }}>{r.so_dien_thoai}</a>}
      <select className="form-input" style={{ marginTop: 6 }} value={r.cong_ty_hien_thi_id ?? ''}
        onChange={(e) => doi({ cong_ty_id: e.target.value ? Number(e.target.value) : null })}>
        <option value="">— Công ty phỏng vấn —</option>
        {congTyList.map((ct) => <option key={ct.id} value={ct.id}>{ct.ten_cong_ty}</option>)}
      </select>
      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        {r.trang_thai === 'cho' ? (
          <>
            <button className="btn-primary" onClick={() => doi({ trang_thai: 'da_dua' })} disabled={capNhat.isPending}>Đã đưa</button>
            <button className="btn-ghost" onClick={() => doi({ ngay: congNgay(String(r.ngay).slice(0, 10), 1) })} disabled={capNhat.isPending}>Dời sang hôm sau</button>
            <button className="btn-ghost" onClick={() => doi({ trang_thai: 'huy' })} disabled={capNhat.isPending}>Huỷ</button>
          </>
        ) : (
          <button className="btn-ghost" onClick={() => doi({ trang_thai: 'cho' })} disabled={capNhat.isPending}>Đưa về chờ</button>
        )}
      </div>
      {err && <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{err}</div>}
    </div>
  );
}

export default function DuaDon() {
  const homNay = ngayVN(0);
  const [ngay, setNgay] = useState(homNay);
  const [them, setThem] = useState(false);
  const { data, isLoading } = useDuaDonList(ngay);
  const { data: ctRes } = useCongTyList();
  const ds = data?.data ?? [];
  const congTyList = ctRes?.data ?? [];
  const soCho = ds.filter((r) => r.trang_thai === 'cho').length;

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Đưa đi phỏng vấn</h2>
        <Link to="/ktx" style={{ fontSize: 13 }}>← KTX</Link>
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        <button className={ngay === homNay ? 'btn-primary' : 'btn-ghost'} onClick={() => setNgay(homNay)}>Hôm nay</button>
        <button className={ngay === ngayVN(1) ? 'btn-primary' : 'btn-ghost'} onClick={() => setNgay(ngayVN(1))}>Ngày mai</button>
        <input className="form-input" type="date" value={ngay} onChange={(e) => e.target.value && setNgay(e.target.value)} style={{ width: 'auto' }} />
      </div>
      <div style={{ ...S.note, marginBottom: 10 }}>
        {fmtNgay(ngay)}: {soCho} người chờ đưa. Người mới được xếp phòng KTX tự có tên ở ngày hôm sau.
      </div>
      {them ? <ThemNguoi ngay={ngay} onClose={() => setThem(false)} />
        : <button className="btn-ghost" style={{ marginBottom: 10 }} onClick={() => setThem(true)}>+ Thêm người</button>}
      {isLoading && <div style={S.note}>Đang tải...</div>}
      {!isLoading && ds.length === 0 && <div style={S.note}>Không có ai trong ngày này.</div>}
      {ds.map((r) => <TheNguoi key={r.id} r={r} congTyList={congTyList} />)}
      <ThongBaoPanel />
    </div>
  );
}

const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 10 },
  note: { fontSize: 12, color: 'var(--text2)' },
  sub: { fontSize: 12, color: 'var(--text2)' },
  row: {
    display: 'flex', justifyContent: 'space-between', gap: 8, width: '100%', textAlign: 'left',
    background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px',
    marginTop: 6, color: 'var(--text1)', cursor: 'pointer',
  },
};

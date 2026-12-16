// Nhật ký ra vào cổng: lọc theo ngày, công nhân, khoá, loại sự kiện.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useKhoaCongLog, useKhoaCongTrangThai } from '../../hooks/useKhoaCong';
import { homNayVN, fmtGio, fmtNgay, ngayCuaLog, moTaLog, CHIEU, TT_CANH_BAO, Nhan, ChonCongNhan, S } from './chung';

const LIMIT = 50;

export function DongLog({ l, anTen = false }) {
  const [chieu, mau] = CHIEU[l.chieu] || CHIEU.khong_ro;
  const loi = l.loai_su_kien !== 'mo_khoa';
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--border)' }}>
      <div style={{ ...S.mono, fontSize: 13, width: 44 }}>{fmtGio(l.thoi_gian)}</div>
      <div style={{ width: 44 }}>{!loi && <Nhan mau={mau}>{chieu}</Nhan>}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        {!anTen && (
          <div style={{ fontSize: 13, fontWeight: 600, color: loi ? 'var(--red)' : 'var(--text1)' }}>
            {l.cong_nhan_id
              ? <Link to={`/cong-nhan/${l.cong_nhan_id}`}>{l.ho_ten}</Link>
              : loi ? 'Không rõ ai' : l.ma_so ? 'Chưa gán công nhân' : '—'}
          </div>
        )}
        <div style={S.note}>
          {moTaLog(l)} · {l.khoa_ten}{l.khoa_dia_chi ? ` (${l.khoa_dia_chi})` : ''}
        </div>
      </div>
      {l.canh_bao_id && <Nhan mau={TT_CANH_BAO[l.canh_bao_trang_thai]?.[1]}>{TT_CANH_BAO[l.canh_bao_trang_thai]?.[0]}</Nhan>}
    </div>
  );
}

// Danh sách log nhóm theo ngày
export function DanhSachLog({ ds, anTen }) {
  const nhom = [];
  for (const l of ds) {
    const ngay = ngayCuaLog(l.thoi_gian);
    if (!nhom.length || nhom.at(-1).ngay !== ngay) nhom.push({ ngay, ds: [] });
    nhom.at(-1).ds.push(l);
  }
  return nhom.map((g) => (
    <div key={g.ngay} style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {fmtNgay(g.ds[0].thoi_gian)}
      </div>
      {g.ds.map((l) => <DongLog key={l.id} l={l} anTen={anTen} />)}
    </div>
  ));
}

export default function NhatKy() {
  const [tu, setTu] = useState(homNayVN(-6));
  const [den, setDen] = useState(homNayVN(0));
  const [cn, setCn] = useState(null);
  const [khoaId, setKhoaId] = useState('');
  const [loai, setLoai] = useState('');
  const [chuaGan, setChuaGan] = useState(false);
  const [page, setPage] = useState(1);
  const { data: ttRes } = useKhoaCongTrangThai();
  const dsKhoa = ttRes?.data?.khoa ?? [];
  const params = {
    tu, den, page, limit: LIMIT,
    cong_nhan_id: cn?.id, khoa_cong_id: khoaId || undefined,
    loai_su_kien: loai || undefined, chua_gan: chuaGan ? 1 : undefined,
  };
  const { data, isLoading, isError, error } = useKhoaCongLog(params);
  const ds = data?.data ?? [];
  const total = data?.meta?.total ?? 0;
  const doi = (fn) => (v) => { fn(v); setPage(1); };

  return (
    <div>
      <div style={S.card}>
        <div style={{ ...S.row, marginBottom: 8 }}>
          <input type="date" className="form-input" style={{ width: 'auto' }} value={tu} onChange={(e) => e.target.value && doi(setTu)(e.target.value)} />
          <span style={S.note}>đến</span>
          <input type="date" className="form-input" style={{ width: 'auto' }} value={den} onChange={(e) => e.target.value && doi(setDen)(e.target.value)} />
          <select className="form-input" style={{ width: 'auto' }} value={khoaId} onChange={(e) => doi(setKhoaId)(e.target.value)}>
            <option value="">Tất cả khoá</option>
            {dsKhoa.map((k) => <option key={k.id} value={k.id}>{k.ten}</option>)}
          </select>
          <select className="form-input" style={{ width: 'auto' }} value={loai} onChange={(e) => doi(setLoai)(e.target.value)}>
            <option value="">Mọi sự kiện</option>
            <option value="mo_khoa">Mở cổng</option>
            <option value="khong_nhan_dien">Không nhận diện được</option>
            <option value="canh_bao_khoa">Báo động khoá</option>
          </select>
          <label style={{ ...S.note, display: 'flex', gap: 4, alignItems: 'center' }}>
            <input type="checkbox" checked={chuaGan} onChange={(e) => doi(setChuaGan)(e.target.checked)} /> Chỉ vân tay chưa gán
          </label>
        </div>
        <ChonCongNhan value={cn} onChon={doi(setCn)} placeholder="Lọc theo công nhân (tên, CCCD, SĐT)" />
      </div>

      <div style={S.card}>
        <div style={{ ...S.note, marginBottom: 6 }}>{total} lượt</div>
        {isLoading && <div style={S.note}>Đang tải...</div>}
        {isError && <div style={S.loi}>{error?.message ?? 'Không tải được'}</div>}
        {!isLoading && !ds.length && <div style={S.note}>Chưa có lượt ra vào nào trong khoảng này.</div>}
        <DanhSachLog ds={ds} anTen={!!cn} />
        {total > LIMIT && (
          <div style={{ ...S.row, justifyContent: 'center', marginTop: 8 }}>
            <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Trước</button>
            <span style={S.note}>Trang {page}/{Math.ceil(total / LIMIT)}</span>
            <button className="btn-ghost" disabled={page * LIMIT >= total} onClick={() => setPage(page + 1)}>Sau ›</button>
          </div>
        )}
      </div>
    </div>
  );
}

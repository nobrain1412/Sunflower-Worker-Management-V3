// Lấy danh sách công ty đang tuyển từ API công khai /api/tuyen-dung
// rồi chọn 1 công ty cho hôm nay (xoay vòng theo ngày, không cần database).

export async function fetchJobs(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Không đọc được danh sách việc làm (${res.status}) từ ${url}`);
  const body = await res.json();
  const rows = Array.isArray(body) ? body : body?.data;
  if (!Array.isArray(rows)) throw new Error('API việc làm trả về sai định dạng (cần mảng data)');
  return rows.filter((r) => r && r.id != null && r.ten_cong_ty);
}

// Số ngày kể từ 1970-01-01 theo giờ Việt Nam.
export function dayNumber(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date); // YYYY-MM-DD
  return Math.floor(Date.parse(parts + 'T00:00:00Z') / 86_400_000);
}

export function pickJob(rows, { jobId, skipJobIds = [], date = new Date(), timeZone = 'Asia/Ho_Chi_Minh' } = {}) {
  if (jobId) {
    const found = rows.find((r) => String(r.id) === String(jobId));
    if (!found) throw new Error(`Không thấy công ty có id ${jobId}`);
    return found;
  }
  const list = rows
    .filter((r) => !skipJobIds.includes(String(r.id)))
    .sort((a, b) => Number(a.id) - Number(b.id));
  if (!list.length) throw new Error('Không còn công ty nào để đăng');
  return list[dayNumber(date, timeZone) % list.length];
}

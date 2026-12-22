// Ngày hôm nay theo giờ Việt Nam dạng 'YYYY-MM-DD'.
// Không dùng toISOString(): đó là ngày UTC → trước 7h sáng bị lùi về hôm qua.
export function homNayVN(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
}

/**
 * ابزار خروجی CSV سازگار با Microsoft Excel فارسی (UTF-8 BOM)
 * همراه با خنثی‌سازی CSV Formula Injection برای امنیت
 */

function neutralizeCell(raw: string): string {
  // جلوگیری از اجرای فرمول هنگام باز کردن فایل در Excel/Sheets
  if (/^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  const str = neutralizeCell(String(value));
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildCsvResponse(filename: string, headers: string[], rows: unknown[][]): Response {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM برای نمایش صحیح حروف فارسی در اکسل
  const body = `\uFEFF${lines.join('\r\n')}`;
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

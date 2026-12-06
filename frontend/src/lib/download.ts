/** Скачивание файла без сети (ФТ-12.5): Blob + object URL; имя файла не содержит секретов. */
export function downloadText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportFileName(ext: 'txt' | 'csv', d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `passwords-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.${ext}`;
}

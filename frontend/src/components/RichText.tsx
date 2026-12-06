import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useI18n } from '../i18n';

/**
 * Простая разметка статических текстов i18n (без innerHTML): строки через `\n` — абзацы,
 * строки с `- ` — пункты списка, `[текст](https://…|/путь)` — ссылки. Внутренние пути получают
 * языковой префикс. В тексты не подставляются пользовательские данные.
 */
const LINK = /\[([^\]]+)\]\(((?:https:\/\/|\/)[^)\s]*)\)/g;

function inline(text: string, href: (p: string) => string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const [whole, label = '', url = ''] = m;
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      url.startsWith('/') ? (
        <Link key={at} to={href(url)}>
          {label}
        </Link>
      ) : (
        <a key={at} href={url} rel="noopener noreferrer" target="_blank">
          {label}
        </a>
      ),
    );
    last = at + whole.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ text }: { text: string }) {
  const { href } = useI18n();
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  const flush = () => {
    if (items.length) {
      blocks.push(
        <ul key={`ul${blocks.length}`}>
          {items.map((it, i) => (
            <li key={i}>{inline(it, href)}</li>
          ))}
        </ul>,
      );
      items = [];
    }
  };
  for (const line of text.split('\n')) {
    if (line.startsWith('- ')) {
      items.push(line.slice(2));
      continue;
    }
    flush();
    if (line.trim()) blocks.push(<p key={`p${blocks.length}`}>{inline(line, href)}</p>);
  }
  flush();
  return <>{blocks}</>;
}

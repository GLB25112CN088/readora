// Tiny, safe markdown renderer for AI answers (headings, bullets, numbered lists, bold, italic, code).
// No dangerouslySetInnerHTML — everything becomes React elements.
import React from 'react';

function inline(text, keyBase) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) out.push(<strong key={k}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={k}>{tok.slice(1, -1)}</code>);
    else out.push(<em key={k}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }) {
  const lines = String(text || '').split('\n');
  const blocks = [];
  let list = null;
  let code = null;
  const flush = () => {
    if (list) {
      const Tag = list.ordered ? 'ol' : 'ul';
      blocks.push(
        <Tag key={`l${blocks.length}`}>
          {list.items.map((it, i) => (
            <li key={i}>{inline(it, `li${blocks.length}-${i}`)}</li>
          ))}
        </Tag>,
      );
      list = null;
    }
  };
  lines.forEach((raw, idx) => {
    const line = raw.replace(/\s+$/, '');
    if (line.startsWith('```')) {
      if (code) {
        blocks.push(<pre key={`c${idx}`}><code>{code.join('\n')}</code></pre>);
        code = null;
      } else {
        flush();
        code = [];
      }
      return;
    }
    if (code) {
      code.push(raw);
      return;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    const ul = line.match(/^\s*[-*•]\s+(.*)/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)/);
    if (h) {
      flush();
      const level = Math.min(4, h[1].length + 1);
      const Tag = `h${level}`;
      blocks.push(<Tag key={`h${idx}`}>{inline(h[2], `h${idx}`)}</Tag>);
    } else if (ul || ol) {
      const ordered = !!ol;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((ul || ol)[1]);
    } else if (!line.trim()) {
      flush();
    } else {
      flush();
      blocks.push(<p key={`p${idx}`}>{inline(line, `p${idx}`)}</p>);
    }
  });
  if (code) blocks.push(<pre key="cend"><code>{code.join('\n')}</code></pre>);
  flush();
  return <div className="md">{blocks}</div>;
}

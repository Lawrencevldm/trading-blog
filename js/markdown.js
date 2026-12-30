/**
 * Lightweight, zero-dependency YAML Frontmatter & Markdown parser
 * Optimized for Vietnamese macro reports, economic calendar tables,
 * split analysis panels ("Lý do & Tác động" / "Cơ hội & Rủi ro"), and TOC extraction.
 */

(function (global) {
  'use strict';

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugifyHeading(text) {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'muc';
  }

  /**
   * Parse simple YAML frontmatter delimited by --- at the top of a Markdown file.
   */
  function parseFrontmatter(raw) {
    const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

    if (!match) {
      return { data: {}, content: normalized };
    }

    const yamlBlock = match[1];
    const content = match[2].trim();
    const data = {};

    const lines = yamlBlock.split('\n');
    let currentKey = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith('#')) continue;

      // List item under previous key (e.g. tags:\n  - Vĩ mô)
      const listMatch = line.match(/^\s*-\s+(.*)$/);
      if (listMatch && currentKey) {
        if (!Array.isArray(data[currentKey])) {
          data[currentKey] = [];
        }
        data[currentKey].push(stripQuotes(listMatch[1].trim()));
        continue;
      }

      const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
      if (!kvMatch) continue;

      const key = kvMatch[1].trim();
      const rawVal = kvMatch[2].trim();
      currentKey = key;

      if (!rawVal) {
        data[key] = [];
      } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        const inner = rawVal.slice(1, -1).trim();
        data[key] = inner
          ? inner.split(',').map((item) => stripQuotes(item.trim())).filter(Boolean)
          : [];
      } else if (rawVal === 'true' || rawVal === 'false') {
        data[key] = rawVal === 'true';
      } else {
        data[key] = stripQuotes(rawVal);
      }
    }

    return { data, content };
  }

  function stripQuotes(val) {
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      return val.slice(1, -1);
    }
    return val;
  }

  /**
   * Format inline Markdown syntax (code, links, bold, italic, strikethrough).
   */
  function parseInline(text) {
    const codeSpans = [];
    let safe = text.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeSpans.length;
      codeSpans.push('<code>' + escapeHtml(code) + '</code>');
      return '\u0000CODE' + idx + '\u0000';
    });

    safe = escapeHtml(safe);

    // Images ![alt](url)
    safe = safe.replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
      (_, alt, src, title) => {
        const cleanSrc = sanitizeUrl(src);
        const titleAttr = title ? ' title="' + title + '"' : '';
        return '<img src="' + cleanSrc + '" alt="' + alt + '" loading="lazy"' + titleAttr + ' />';
      }
    );

    // Links [label](url)
    safe = safe.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const cleanHref = sanitizeUrl(href);
      const isExternal = /^https?:\/\//i.test(cleanHref);
      const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a href="' + cleanHref + '"' + attrs + '>' + label + '</a>';
    });

    // Bold + Italic
    safe = safe.replace(/\*\*\*((?:(?!\*\*\*).)+)\*\*\*/g, '<strong><em>$1</em></strong>');
    // Bold (allows nested single-asterisk italics inside bold spans)
    safe = safe.replace(/\*\*((?:(?!\*\*).)+)\*\*/g, '<strong>$1</strong>');
    safe = safe.replace(/__((?:(?!__).)+)__/g, '<strong>$1</strong>');
    // Italic
    safe = safe.replace(/(^|[\s(>])\*([^*\n]+)\*(?=[\s).,!?;:<]|$)/g, '$1<em>$2</em>');
    safe = safe.replace(/(^|[\s(>])_([^_\n]+)_(?=[\s).,!?;:<]|$)/g, '$1<em>$2</em>');
    // Strikethrough
    safe = safe.replace(/~~([^~]+)~~/g, '<del>$1</del>');

    // Restore inline code
    safe = safe.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeSpans[Number(idx)]);
    return safe;
  }

  function sanitizeUrl(url) {
    const trimmed = url.trim();
    if (/^(javascript|data|vbscript):/i.test(trimmed)) {
      return '#';
    }
    return trimmed;
  }

  function splitTableRow(row) {
    return row
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  }

  function isTableSeparator(line) {
    return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
  }

  /**
   * Detect economic calendar tables (Thời gian, Sự kiện, Mức độ, Dự báo, Kỳ trước)
   * and format impact level indicators nicely.
   */
  function normalizeHeaderKey(text) {
    return slugifyHeading(text.replace(/[*_`]/g, ''));
  }

  function detectColumnClass(headerText) {
    const k = normalizeHeaderKey(headerText);
    if (k.includes('thoi-gian') || k === 'gio' || k === 'time') return 'col-time';
    if (k.includes('su-kien') || k.includes('chi-bao') || k.includes('event')) return 'col-event';
    if (k.includes('muc-do') || k.includes('tac-dong') || k.includes('impact')) return 'col-impact';
    if (k.includes('du-bao') || k.includes('forecast')) return 'col-forecast';
    if (k.includes('ky-truoc') || k.includes('previous')) return 'col-previous';
    return '';
  }

  function formatImpactCell(rawText) {
    const trimmed = rawText.trim();
    // Explicit bar markers like ||||| or 5/5 or Cao/High
    if (/^\|{3,5}$/.test(trimmed)) {
      const n = trimmed.length;
      const bars = '<i></i>'.repeat(n);
      return `<span class="impact-bars impact-${n}" aria-label="Mức độ ${n}/5">${bars}</span>`;
    }
    const lower = normalizeHeaderKey(trimmed);
    if (lower === 'cao' || lower === 'high' || lower === 'cao-high' || lower === 'rat-cao') {
      return `<span class="impact-badge impact-badge-high">${parseInline(trimmed)}</span>`;
    }
    if (lower === 'trung-binh' || lower === 'medium') {
      return `<span class="impact-badge impact-badge-med">${parseInline(trimmed)}</span>`;
    }
    return parseInline(trimmed);
  }

  /**
   * Render Markdown string to HTML and extract headings for Table of Contents.
   */
  function renderMarkdown(markdown) {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const html = [];
    const toc = [];
    const usedIds = new Map();
    let i = 0;

    function uniqueId(base) {
      const count = usedIds.get(base) || 0;
      usedIds.set(base, count + 1);
      return count === 0 ? base : base + '-' + count;
    }

    while (i < lines.length) {
      const line = lines[i];

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Custom split container:
      // :::split
      // ### Lý do & Tác động
      // ...
      // |||
      // ### Cơ hội & Rủi ro
      // ...
      // :::
      if (/^:::split\s*$/i.test(line.trim())) {
        const blockLines = [];
        i++;
        while (i < lines.length && !/^:::\s*$/.test(lines[i].trim())) {
          blockLines.push(lines[i]);
          i++;
        }
        i++; // skip closing :::
        const parts = blockLines.join('\n').split(/^\|\|\|\s*$/m);
        const panelsHtml = parts
          .map((part, idx) => {
            const inner = renderMarkdown(part.trim()).html;
            const variant = idx === 0 ? 'analysis-panel-impact' : 'analysis-panel-risk';
            return `<div class="analysis-panel ${variant}">${inner}</div>`;
          })
          .join('');
        html.push(`<div class="analysis-split-grid">${panelsHtml}</div>`);
        continue;
      }

      // Fenced code block ```
      const fenceMatch = line.match(/^```([\w-]*)\s*$/);
      if (fenceMatch) {
        const lang = fenceMatch[1];
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].match(/^```\s*$/)) {
          codeLines.push(lines[i]);
          i++;
        }
        i++; // skip closing fence
        const langClass = lang ? ' class="language-' + escapeHtml(lang) + '"' : '';
        html.push('<pre><code' + langClass + '>' + escapeHtml(codeLines.join('\n')) + '</code></pre>');
        continue;
      }

      // Horizontal rule
      if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
        html.push('<hr />');
        i++;
        continue;
      }

      // Headings (# to ######)
      const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const rawText = headingMatch[2].trim();
        const id = uniqueId(slugifyHeading(rawText));
        if (level === 2 || level === 3) {
          toc.push({ level, text: rawText.replace(/\*\*/g, '').replace(/`/g, ''), id });
        }
        html.push('<h' + level + ' id="' + id + '">' + parseInline(rawText) + '</h' + level + '>');
        i++;
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        const quoteParagraphs = quoteLines
          .join('\n')
          .split(/\n{2,}/)
          .map((p) => '<p>' + parseInline(p.replace(/\n/g, '<br />')) + '</p>')
          .join('');
        html.push('<blockquote>' + quoteParagraphs + '</blockquote>');
        continue;
      }

      // GFM Table
      if (
        line.includes('|') &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      ) {
        const headers = splitTableRow(line);
        const colClasses = headers.map(detectColumnClass);
        const isEconTable =
          colClasses.includes('col-time') &&
          (colClasses.includes('col-forecast') || colClasses.includes('col-impact'));

        i += 2; // skip header + separator
        const bodyRows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          bodyRows.push(splitTableRow(lines[i]));
          i++;
        }

        const wrapClass = isEconTable ? 'econ-table-wrap' : 'table-wrap';
        const tableClass = isEconTable ? ' class="econ-table"' : '';

        let tableHtml = `<div class="${wrapClass}"><table${tableClass}><thead><tr>`;
        for (let c = 0; c < headers.length; c++) {
          const cls = colClasses[c] ? ` class="${colClasses[c]}"` : '';
          tableHtml += `<th${cls}>${parseInline(headers[c])}</th>`;
        }
        tableHtml += '</tr></thead><tbody>';
        for (const row of bodyRows) {
          tableHtml += '<tr>';
          for (let c = 0; c < headers.length; c++) {
            const cls = colClasses[c] ? ` class="${colClasses[c]}"` : '';
            const rawCell = row[c] || '';
            const content =
              colClasses[c] === 'col-impact'
                ? formatImpactCell(rawCell)
                : parseInline(rawCell);
            tableHtml += `<td${cls}>${content}</td>`;
          }
          tableHtml += '</tr>';
        }
        tableHtml += '</tbody></table></div>';
        html.push(tableHtml);
        continue;
      }

      // Unordered list (supports 2-level nested bullets)
      if (/^\s*[-*+]\s+/.test(line)) {
        const listItems = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const m = lines[i].match(/^(\s*)[-*+]\s+(.*)$/);
          const indent = m[1].replace(/\t/g, '  ').length;
          const text = m[2].trim();
          if (indent >= 2 && listItems.length > 0) {
            listItems[listItems.length - 1].children.push(text);
          } else {
            listItems.push({ text, children: [] });
          }
          i++;
        }
        const ulHtml = listItems
          .map((item) => {
            const nested = item.children.length
              ? '<ul>' + item.children.map((c) => '<li>' + parseInline(c) + '</li>').join('') + '</ul>'
              : '';
            return '<li>' + parseInline(item.text) + nested + '</li>';
          })
          .join('');
        html.push('<ul>' + ulHtml + '</ul>');
        continue;
      }

      // Ordered list (supports nested sub-bullets under numbered items)
      if (/^\s*\d+\.\s+/.test(line)) {
        const orderedItems = [];
        while (i < lines.length) {
          if (/^\s*\d+\.\s+/.test(lines[i])) {
            orderedItems.push({
              text: lines[i].replace(/^\s*\d+\.\s+/, '').trim(),
              children: []
            });
            i++;
          } else if (/^\s{2,}[-*+]\s+/.test(lines[i]) && orderedItems.length > 0) {
            orderedItems[orderedItems.length - 1].children.push(
              lines[i].replace(/^\s*[-*+]\s+/, '').trim()
            );
            i++;
          } else {
            break;
          }
        }
        const olHtml = orderedItems
          .map((item) => {
            const nested = item.children.length
              ? '<ul>' + item.children.map((c) => '<li>' + parseInline(c) + '</li>').join('') + '</ul>'
              : '';
            return '<li>' + parseInline(item.text) + nested + '</li>';
          })
          .join('');
        html.push('<ol>' + olHtml + '</ol>');
        continue;
      }

      // Paragraph
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6})\s+/.test(lines[i]) &&
        !/^```/.test(lines[i]) &&
        !/^:::split\s*$/i.test(lines[i].trim()) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(lines[i])
      ) {
        if (lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
          break;
        }
        paraLines.push(lines[i].trim());
        i++;
      }
      if (paraLines.length) {
        html.push('<p>' + parseInline(paraLines.join(' ')) + '</p>');
      }
    }

    return { html: html.join('\n'), toc };
  }

  /**
   * Estimate reading time in minutes (~220 Vietnamese words / min).
   */
  function estimateReadingTime(text) {
    const words = text
      .replace(/[#>*`_\-|]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return Math.max(1, Math.round(words / 220));
  }

  global.MarkdownEngine = {
    parseFrontmatter,
    renderMarkdown,
    estimateReadingTime
  };
})(window);

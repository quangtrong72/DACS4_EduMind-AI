/**
 * Tiện ích xuất tài liệu ôn tập ra file Markdown (.md) và PDF (Print view chuẩn @media print)
 */

const sanitizeFilename = (name) =>
  String(name || 'edumind-export')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 80);

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Chuyển đổi nhẹ Markdown phổ biến sang HTML sạch để in PDF
 */
const simpleMarkdownToHtml = (md) => {
  const lines = String(md || '').split(/\r?\n/);
  const html = [];
  let inList = false;

  const formatInline = (text) =>
    escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${formatInline(line.replace(/^\s*[-*]\s+/, ''))}</li>`);
      continue;
    }

    if (inList) {
      html.push('</ul>');
      inList = false;
    }

    if (!line.trim()) {
      html.push('<div class="spacer"></div>');
    } else if (/^###\s+/.test(line)) {
      html.push(`<h3>${formatInline(line.replace(/^###\s+/, ''))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      html.push(`<h2>${formatInline(line.replace(/^##\s+/, ''))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      html.push(`<h1>${formatInline(line.replace(/^#\s+/, ''))}</h1>`);
    } else if (/^>\s+/.test(line)) {
      html.push(`<blockquote>${formatInline(line.replace(/^>\s+/, ''))}</blockquote>`);
    } else if (/^---+$/.test(line.trim())) {
      html.push('<hr />');
    } else {
      html.push(`<p>${formatInline(line)}</p>`);
    }
  }
  if (inList) html.push('</ul>');
  return html.join('\n');
};

/**
 * Tải xuống file .md (UTF-8)
 */
export function downloadMarkdown(filename, markdownContent) {
  const safeName = sanitizeFilename(filename).replace(/\.md$/i, '') + '.md';
  const blob = new Blob([String(markdownContent || '')], {
    type: 'text/markdown;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Mở cửa sổ in chuẩn @media print để lưu PDF / in tài liệu ôn tập
 */
export function exportMarkdownToPdf(title, markdownContent, subtitle = '') {
  const printWindow = window.open('', '_blank', 'width=900,height=700');
  if (!printWindow) {
    window.alert('Trình duyệt đang chặn cửa sổ bật lên (pop-up). Hãy cho phép pop-up để xuất PDF.');
    return;
  }

  const bodyHtml = simpleMarkdownToHtml(markdownContent);
  const nowStr = new Date().toLocaleString('vi-VN');

  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} - EduMind AI</title>
  <style>
    @page { size: A4; margin: 18mm; }
    body {
      font-family: "Segoe UI", Arial, sans-serif;
      color: #0f172a;
      line-height: 1.65;
      font-size: 13.5px;
      max-width: 780px;
      margin: 0 auto;
      padding: 20px;
    }
    .doc-header {
      border-bottom: 2px solid #4f46e5;
      padding-bottom: 12px;
      margin-bottom: 20px;
    }
    .doc-brand {
      font-size: 11px;
      font-weight: 700;
      color: #4f46e5;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .doc-title { font-size: 22px; font-weight: 800; margin: 4px 0; color: #0f172a; }
    .doc-meta { font-size: 11.5px; color: #64748b; }
    h1 { font-size: 18px; margin: 18px 0 8px; color: #1e1b4b; }
    h2 { font-size: 15.5px; margin: 16px 0 6px; color: #312e81; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    h3 { font-size: 14px; margin: 12px 0 4px; color: #334155; }
    p { margin: 6px 0; }
    ul { margin: 6px 0 10px 22px; padding: 0; }
    li { margin: 4px 0; }
    blockquote {
      margin: 10px 0;
      padding: 8px 12px;
      border-left: 3px solid #4f46e5;
      background: #eef2ff;
      color: #1e293b;
      border-radius: 0 8px 8px 0;
    }
    code {
      font-family: Consolas, monospace;
      background: #f1f5f9;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 12px;
    }
    hr { border: none; border-top: 1px solid #cbd5e1; margin: 16px 0; }
    .spacer { height: 6px; }
    .no-print {
      margin-top: 24px;
      text-align: center;
    }
    .no-print button {
      background: #4f46e5;
      color: #fff;
      border: none;
      padding: 8px 18px;
      border-radius: 8px;
      font-weight: 700;
      cursor: pointer;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div class="doc-brand">EduMind AI · Tài liệu ôn tập</div>
    <div class="doc-title">${escapeHtml(title)}</div>
    <div class="doc-meta">${subtitle ? `${escapeHtml(subtitle)} · ` : ''}Xuất lúc ${escapeHtml(nowStr)}</div>
  </div>
  <main>${bodyHtml}</main>
  <div class="no-print">
    <button onclick="window.print()">In / Lưu thành PDF</button>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`);
  printWindow.document.close();
}

/**
 * Định dạng bộ đề Quiz sang Markdown kèm bảng đáp án & giải thích
 */
export function formatQuizToMarkdown(quizList, title = 'Đề luyện tập trắc nghiệm', subjectName = '') {
  const lines = [
    `# ${title}`,
    subjectName ? `**Môn học:** ${subjectName}` : '',
    `**Số câu hỏi:** ${quizList.length}`,
    '',
    '---',
    '',
  ].filter((l) => l !== null);

  quizList.forEach((q, idx) => {
    lines.push(`### Câu ${idx + 1}: ${q.question}`);
    (q.options || []).forEach((opt) => {
      lines.push(`- ${opt}`);
    });
    lines.push('');
  });

  lines.push('---', '', '## Đáp án & Giải thích', '');
  quizList.forEach((q, idx) => {
    lines.push(`- **Câu ${idx + 1}: Đáp án ${q.answer}** — ${q.explanation || ''}`);
  });

  return lines.join('\n');
}

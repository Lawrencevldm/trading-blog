#!/usr/bin/env node
/**
 * Tự động quét đệ quy thư mục posts/ (bao gồm 5 thư mục chuyên mục con)
 * để sinh posts/manifest.json mới nhất.
 * Chạy trực tiếp trên Node.js >= 18 (không cần cài thêm package ngoài).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const postsDir = path.join(rootDir, 'posts');
const manifestPath = path.join(postsDir, 'manifest.json');

function extractDate(raw, filename) {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---/);
  if (fmMatch) {
    const dateMatch = fmMatch[1].match(/^date\s*:\s*["']?([^"'\n]+)["']?\s*$/m);
    if (dateMatch && dateMatch[1].trim()) {
      return dateMatch[1].trim();
    }
  }
  const nameMatch = filename.match(/(\d{4}-\d{2}-\d{2})/);
  return nameMatch ? nameMatch[1] : '';
}

function walkMarkdownFiles(dir, baseDir) {
  const results = [];
  const accidentalTxt = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');

    if (entry.isDirectory()) {
      const sub = walkMarkdownFiles(fullPath, baseDir);
      results.push(...sub.results);
      accidentalTxt.push(...sub.accidentalTxt);
    } else if (entry.isFile()) {
      if (/\.md\.txt$/i.test(entry.name)) {
        accidentalTxt.push(relPath);
      } else if (/\.md$/i.test(entry.name)) {
        results.push({ relPath, fullPath });
      }
    }
  }
  return { results, accidentalTxt };
}

function main() {
  if (!fs.existsSync(postsDir)) {
    fs.mkdirSync(postsDir, { recursive: true });
  }

  const { results, accidentalTxt } = walkMarkdownFiles(postsDir, postsDir);

  if (accidentalTxt.length > 0) {
    console.warn(
      `[Cảnh báo] Phát hiện tệp đuôi .md.txt bị bỏ qua trong posts/: ${accidentalTxt.join(', ')}. ` +
        'Hãy đổi đuôi thành .md để bài viết được hiển thị.'
    );
  }

  const posts = results
    .map(({ relPath, fullPath }) => {
      const raw = fs.readFileSync(fullPath, 'utf8');
      const date = extractDate(raw, path.basename(relPath));
      return { filename: relPath, date };
    })
    .sort((a, b) => {
      const byDate = (b.date || '').localeCompare(a.date || '');
      if (byDate !== 0) return byDate;
      return b.filename.localeCompare(a.filename);
    });

  const manifestList = posts.map((p) => p.filename);
  const output = JSON.stringify(manifestList, null, 2) + '\n';

  fs.writeFileSync(manifestPath, output, 'utf8');
  console.log(
    `[manifest] Đã cập nhật posts/manifest.json với ${manifestList.length} bài viết:`
  );
  for (const name of manifestList) {
    console.log(`  - ${name}`);
  }
}

main();

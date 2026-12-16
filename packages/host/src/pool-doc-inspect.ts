import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname } from "node:path";
import { promisify } from "node:util";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

/** Extract readable text from PDF, DOCX, XLSX, or inspect image dimensions/diff inside locked repo. */
export async function inspectDocumentTool(
  relPath: string,
  comparePath?: string,
  root = lockedRepo().path,
): Promise<string> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  if (!existsSync(loc.abs)) return `File not found: ${loc.clean}`;
  const ext = extname(loc.clean).toLowerCase();
  const size = statSync(loc.abs).size;

  if (comparePath) {
    const cmp = resolveLockedPath(comparePath, root);
    if (!cmp || !existsSync(cmp.abs)) return `Compare file not found: ${comparePath}`;
    // diff_score is the summed channel difference (-1 only when the sizes differ). changed_pixels counts the
    // pixels where any colour channel differs, and bbox is their bounding box (None when nothing changed).
    const py = [
      "import sys",
      "from PIL import Image, ImageChops",
      "a = Image.open(sys.argv[1]).convert('RGBA'); b = Image.open(sys.argv[2]).convert('RGBA')",
      "same = open(sys.argv[1], 'rb').read() == open(sys.argv[2], 'rb').read()",
      "if a.size != b.size:",
      "    print(f'A={a.size} B={b.size} same_bytes={same} diff_score=-1 changed_pixels=size_mismatch bbox=None')",
      "else:",
      "    d = ImageChops.difference(a, b)",
      "    score = sum(sum(p) for p in d.getdata())",
      "    r, g, bl, _ = d.split()",
      "    m = ImageChops.lighter(ImageChops.lighter(r, g), bl)",
      "    changed = sum(1 for v in m.getdata() if v)",
      "    total = a.size[0] * a.size[1]",
      "    print(f'A={a.size} B={b.size} same_bytes={same} diff_score={score} changed_pixels={changed}/{total} bbox={m.getbbox()}')",
    ].join("\n");
    const res = await execFileAsync("python", ["-c", py, loc.abs, cmp.abs], {
      windowsHide: true,
      timeout: 10_000,
    }).catch(() => null);
    if (res?.stdout.trim()) return res.stdout.trim();
    const same = readFileSync(loc.abs).equals(readFileSync(cmp.abs));
    return `Image diff: ${loc.clean} (${size}B) vs ${cmp.clean} (${statSync(cmp.abs).size}B) -> identical=${same}`;
  }

  if (ext === ".pdf") {
    const py =
      "import sys; " +
      "try:\n import pypdf; r=pypdf.PdfReader(sys.argv[1]); print('\\n---\\n'.join(p.extract_text() or '' for p in r.pages[:15]))\n" +
      "except Exception:\n import fitz; d=fitz.open(sys.argv[1]); print('\\n---\\n'.join(p.get_text() for p in d[:15]))";
    const res = await execFileAsync("python", ["-c", py, loc.abs], {
      windowsHide: true,
      timeout: 12_000,
    }).catch(() => null);
    if (res?.stdout.trim()) return res.stdout.trim().slice(0, 12_000);
    return `PDF ${loc.clean} (${size} bytes). Install pypdf or pymupdf for text extraction.`;
  }

  if (ext === ".docx") {
    const py =
      "import sys, zipfile, xml.etree.ElementTree as ET; " +
      "z=zipfile.ZipFile(sys.argv[1]); root=ET.fromstring(z.read('word/document.xml')); " +
      "print('\\n'.join(''.join(p.itertext()) for p in root.iter() if p.tag.endswith('}p')))";
    const res = await execFileAsync("python", ["-c", py, loc.abs], {
      windowsHide: true,
      timeout: 10_000,
    }).catch(() => null);
    if (res?.stdout.trim()) return res.stdout.trim().slice(0, 12_000);
    return `DOCX ${loc.clean} (${size} bytes) — unable to parse XML.`;
  }

  if (ext === ".pptx") {
    // Slide text in slide order (slide2 before slide10), one block per slide. Speaker notes are not read yet.
    const py = [
      "import re, sys, zipfile, xml.etree.ElementTree as ET",
      "A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'",
      "z = zipfile.ZipFile(sys.argv[1])",
      "num = lambda n: int(re.search(r'(\\d+)\\.xml$', n).group(1))",
      "names = sorted((n for n in z.namelist() if re.fullmatch(r'ppt/slides/slide\\d+\\.xml', n)), key=num)",
      "out = []",
      "for n in names:",
      "    root = ET.fromstring(z.read(n))",
      "    paras = [''.join(t.text or '' for t in p.iter(A + 't')) for p in root.iter(A + 'p')]",
      "    out.append('## Slide %d\\n' % num(n) + '\\n'.join(p for p in paras if p.strip()))",
      "print('\\n\\n'.join(out) or 'No slides found')",
    ].join("\n");
    const res = await execFileAsync("python", ["-c", py, loc.abs], {
      windowsHide: true,
      timeout: 10_000,
    }).catch(() => null);
    // Python prints \r\n on Windows; the text returned to the agent uses \n everywhere.
    if (res?.stdout.trim()) return res.stdout.replace(/\r\n/g, "\n").trim().slice(0, 12_000);
    return `PPTX ${loc.clean} (${size} bytes) — unable to parse XML.`;
  }

  if (ext === ".xlsx") {
    const py =
      "import sys; import openpyxl; wb=openpyxl.load_workbook(sys.argv[1], data_only=True); " +
      "out=[]; [out.append(f'## {s}\\n'+'\\n'.join('\\t'.join(str(c or '') for c in row) for row in list(wb[s].iter_rows(values_only=True))[:40])) for s in wb.sheetnames[:6]]; print('\\n\\n'.join(out))";
    const res = await execFileAsync("python", ["-c", py, loc.abs], {
      windowsHide: true,
      timeout: 10_000,
    }).catch(() => null);
    if (res?.stdout.trim()) return res.stdout.trim().slice(0, 12_000);
    return `XLSX ${loc.clean} (${size} bytes). Install openpyxl for cell dump.`;
  }

  return `${loc.clean} (${size} bytes, ${ext || "binary"})`;
}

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
    const py =
      "import sys; from PIL import Image, ImageChops; " +
      "a=Image.open(sys.argv[1]).convert('RGBA'); b=Image.open(sys.argv[2]).convert('RGBA'); " +
      "diff=(a.size==b.size) and sum(sum(p) for p in ImageChops.difference(a,b).getdata()) or -1; " +
      'print(f\'A={a.size} B={b.size} same_bytes={open(sys.argv[1],"rb").read()==open(sys.argv[2],"rb").read()} diff_score={diff}\')';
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

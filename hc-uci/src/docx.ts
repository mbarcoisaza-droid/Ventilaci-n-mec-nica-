/** Documento Word mínimo (.docx = zip sin compresión con WordprocessingML). */
import { Section } from './model';

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (u: Uint8Array) => { let c = 0xffffffff; for (const b of u) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const dir: number[][] = [];
  const parts: Uint8Array[] = [];
  let off = 0;
  const le = (n: number, b: number) => Array.from({ length: b }, (_, i) => Math.floor(n / 2 ** (8 * i)) & 255);
  for (const [name, text] of files) {
    const nm = enc.encode(name), d = enc.encode(text);
    const meta = [...le(20, 2), ...le(0x800, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2), ...le(crc(d), 4), ...le(d.length, 4), ...le(d.length, 4), ...le(nm.length, 2), ...le(0, 2)];
    const head = Uint8Array.from([0x50, 0x4b, 3, 4, ...meta, ...nm]);
    parts.push(head, d);
    dir.push([0x50, 0x4b, 1, 2, ...le(20, 2), ...meta, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(off, 4), ...nm]);
    off += head.length + d.length;
  }
  const cd = dir.flat();
  parts.push(Uint8Array.from([...cd, 0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...le(files.length, 2), ...le(files.length, 2), ...le(cd.length, 4), ...le(off, 4), 0, 0]));
  const out = new Uint8Array(parts.reduce((a, x) => a + x.length, 0));
  let i = 0;
  for (const x of parts) { out.set(x, i); i += x.length; }
  return out;
}

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (s: string, bold: boolean) => `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(s)}</w:t></w:r>`;

export function buildDocx(sections: Section[]): Uint8Array {
  const paras = sections.flatMap((s) => [
    ...s.text.split('\n').map((l) => {
      const m = s.id === 'encabezado' ? [l, l, ''] : /^([A-ZÁÉÍÓÚÑ ,]{5,}:)(.*)$/.exec(l);
      return `<w:p>${m ? run(m[1], true) + (m[2] ? run(m[2], false) : '') : run(l, false)}</w:p>`;
    }),
    '<w:p/>',
  ]);
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    ['[Content_Types].xml', `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels', `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml', `${x}<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="21"/><w:lang w:val="es-CO"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`],
    ['word/document.xml', `${x}<w:document ${ns}><w:body>${paras.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]);
}

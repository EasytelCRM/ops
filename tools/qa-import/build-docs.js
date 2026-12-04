#!/usr/bin/env node
/**
 * Writes a deal's two QA documents into its folder:
 *   QA booking - <Client>.docx   only the lines to read out (script.js decides which)
 *   QA notes - <Client>.docx     what to sort out before or during the call
 *
 * Usage: node build-docs.js <reading.json> <deal folder>
 *
 * Never overwrites: if a doc is already there (staff may have edited it), the new one is
 * saved as "... (2).docx". Prints the paths it wrote as JSON.
 *
 * Format matches the old QA templates and the reference booking Ray edited: Calibri 11pt, A4,
 * 1" margins, 8pt after each paragraph at 1.08 line spacing.
 */
const fs = require('fs');
const path = require('path');
const { Document, Packer, Paragraph, TextRun, LevelFormat, AlignmentType } = require('docx');
const { scriptLines, builderChecks, fileStem } = require('./script');

const SPACING = { after: 160, line: 259 };

function para(segs, extra = {}) {
  return new Paragraph({
    spacing: SPACING,
    ...extra,
    children: segs.map((s) => {
      if (typeof s === 'string') return new TextRun({ text: s });
      if (s.b !== undefined) return new TextRun({ text: s.b, bold: true });
      if (s.fill !== undefined) return new TextRun({ text: s.fill, bold: true, highlight: 'yellow' });
      if (s.cue !== undefined) return new TextRun({ text: s.cue, italics: true, color: '7F7F7F' });
      throw new Error(`Unknown segment ${JSON.stringify(s)}`);
    }),
  });
}

const page = { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } };
const styles = { default: { document: { run: { font: 'Calibri', size: 22 } } } };
const numbering = {
  config: [
    {
      reference: 'bullets',
      levels: [
        {
          level: 0,
          format: LevelFormat.BULLET,
          text: '•',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 720, hanging: 360 } } },
        },
      ],
    },
  ],
};

function notesDoc(reading) {
  const x = reading.extracted || {};
  const checks = [...(Array.isArray(reading.checks) ? reading.checks : []), ...builderChecks(reading)];
  const name = (x.client && (x.client.company || x.client.trading_name)) || 'Unknown client';
  const children = [
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: `QA notes – ${name}`, bold: true, size: 32 })] }),
    para(['Things the paperwork flagged. Sort these out before or during the QA call; none of it is read out.']),
  ];
  if (checks.length)
    for (const c of checks)
      children.push(
        new Paragraph({
          numbering: { reference: 'bullets', level: 0 },
          spacing: { after: 120, line: 259 },
          children: [new TextRun({ text: String(c.label || '').trim(), bold: true }), new TextRun({ text: ` ${String(c.detail || '').trim()}` })],
        }),
      );
  else children.push(para(['Nothing flagged. Still compare the booking with the paperwork before calling.']));
  children.push(
    para(['Not copied into the QA booking or the CRM: the Direct Debit bank details.'], { spacing: { before: 240, after: 160 } }),
  );
  return children;
}

/** "QA booking - X.docx", or "QA booking - X (2).docx" if that is taken. */
function freePath(dir, base) {
  let p = path.join(dir, `${base}.docx`);
  for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${base} (${i}).docx`);
  return p;
}

async function save(children, file) {
  const doc = new Document({ styles, numbering, sections: [{ properties: { page }, children }] });
  fs.writeFileSync(file, await Packer.toBuffer(doc));
}

async function build(reading, dir) {
  const stem = fileStem(reading);
  const booking = freePath(dir, `QA booking - ${stem}`);
  const notes = freePath(dir, `QA notes - ${stem}`);
  await save(scriptLines(reading).map((l) => para(l)), booking);
  await save(notesDoc(reading), notes);
  return { booking: path.basename(booking), notes: path.basename(notes) };
}

module.exports = { build };

if (require.main === module) {
  const [readingPath, dir] = process.argv.slice(2);
  if (!readingPath || !dir) {
    console.error('Usage: node build-docs.js <reading.json> <deal folder>');
    process.exit(2);
  }
  if (!fs.statSync(dir).isDirectory()) throw new Error(`Not a folder: ${dir}`);
  const reading = JSON.parse(fs.readFileSync(readingPath, 'utf8'));
  build(reading, dir)
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}

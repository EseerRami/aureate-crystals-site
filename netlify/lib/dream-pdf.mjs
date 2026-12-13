import {PDFDocument, StandardFonts} from 'pdf-lib';
import {readingSections} from './dream-keepsake.mjs';

export async function makePdf(reading) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Your Aureate Crystals dream reading');
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const heading = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const supported = new Set(regular.getCharacterSet());
  const printable = text => Array.from(text.normalize('NFKC')).map(c=>supported.has(c.codePointAt(0)) ? c : '?').join('');
  let page = pdf.addPage([612,792]);
  let y = 738;
  function ensureSpace(height) {
    if (y - height < 48) {
      page = pdf.addPage([612,792]);
      y = 738;
    }
  }
  function line(text,font,size) {
    ensureSpace(size+5);
    page.drawText(printable(text),{x:52,y,font,size});
    y -= size+5;
  }
  line('Aureate Crystals',heading,24);
  y -= 14;
  for (const [title,paragraphs] of readingSections(reading)) {
    ensureSpace(60);
    line(title,heading,17);
    for (const paragraph of paragraphs) {
      let current = '';
      for (const word of paragraph.split(/\s+/)) {
        const candidate = current ? current+' '+word : word;
        if (current && regular.widthOfTextAtSize(printable(candidate),11)>508) {
          line(current,regular,11);
          current = word;
        } else current = candidate;
      }
      if (current) line(current,regular,11);
      y -= 5;
    }
    y -= 7;
  }
  return pdf.save();
}

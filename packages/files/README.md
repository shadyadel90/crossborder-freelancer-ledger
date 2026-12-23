# Files

Decides what an upload is from its first bytes, and turns it into text.

`inspect(name, bytes)` refuses a program, an empty or oversized file, and a name that disagrees with the content. A PDF that cannot be opened is `Unreadable`. `to-text.ts` reads PDF with pdf.js and photos with Tesseract, and puts Arabic that a PDF stored in painted order back into reading order.

Storage paths start with the region. The regions are names in a table here, not real buckets.

**Check it:** `npm test`

# Files

Decides what an upload is from its first bytes, and turns it into text.

`inspect(name, bytes)` refuses a program, an empty or oversized file, and a name that disagrees with the content. A PDF that cannot be opened is `Unreadable`. `to-text.ts` reads PDF with pdf.js and photos with Tesseract, and puts Arabic that a PDF stored in painted order back into reading order. Two of these programs run at a time, eight wait, and the rest are turned away as busy.

A PDF is opened in a worker thread (`pdf-worker.ts`), two at a time. It is stopped after 20 seconds or above 512 MB, and the file is then `Unreadable`. `pdftoppm` and `tesseract` get a short list of settings and none of the server's keys.

Storage paths start with the region. The regions are names in a table here, not real buckets.

**Check it:** `npm test`

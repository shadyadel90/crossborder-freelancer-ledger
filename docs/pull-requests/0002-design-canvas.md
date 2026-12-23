# 0002 Design canvas

**Branch** `feature/design-canvas` into `main`. **Merged** 23 December 2026.

**What.** A script that saves every built screen as a design frame, three foundation sheets, a canvas made from them, and prompts for Google Stitch.

**Why.** Screens drawn by hand drift from the code. These are taken from the running page, with every style written on the element so a design tool can edit it.

**How it was tested.** 47 frames opened in a browser at their own size: none overflows. The English desktop dashboard frame was compared with the live screen pixel by pixel, with no visible difference. The canvas itself was checked by reading its files, not by opening it.

**Risk.** The script reads the page's stylesheet with its own small cascade. A new kind of selector could be missed, which is why the comparison above should be repeated after large changes to the styles.

No separate review was made of this branch.

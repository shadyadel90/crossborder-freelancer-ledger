# Prompts for Google Stitch

> These prompts describe the first look and the first name. The look of today is in the [design notes](README.md).

Paste one at a time into a new Stitch project. Start with the first, because the others lean on it. They describe the screens as built, so compare the result with the canvas. Nobody has run these prompts yet.

Stitch may invent names, figures or logos. Replace them with the ones here. Keep the disclaimer word for word:

> Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

## 1. Look

```
Set the visual style for a web app called "Keepside", used by freelancers who are paid from abroad and taxed at home. The idea is a duplicate receipt book: white sheets, thin ruled lines, and one carbon-copy blue.
Colours: page #ECEEEE, panels #FFFFFF, text #1B2022, quiet text #535C60, ruled lines #D3D8D9, control borders #87929A, blue #17598A, pale blue #E4EEF5, warning #A1342B on #F8EAE8.
Blue is only for values a machine copied and nobody has checked, for links and for the single main button. Confirmed values are near-black.
Font: IBM Plex Sans, weights 400 and 600. Body 16 px. No capitals for labels.
Panels have an 8 px corner and a 1 px border, with no shadow. Buttons have a 6 px corner and are 44 px tall. Thin line icons, always beside a word.
No gradients, no glow, no emoji, no cards inside cards.
```

## 2. Website, desktop

```
Design a desktop website page, 1360 px wide, in that style.
Header: "Keepside", links How it works, Countries, Test results, and a switch between English and Arabic.
Hero: large headline "Paid in dollars, taxed at home" on the left. On the right, one short paragraph, a main button "Open the dashboard" and a plain button "Read a document". Under them: "This is a working demo, not a service you can sign up for."
Below, one wide panel in three parts divided by dotted tear lines. Top left: "The page you have", a small payout notice stamped SYNTHETIC SAMPLE. Top right, on pale blue: "The copy, for you to check", three lines in blue with date, description and amount, and a button "Confirm line". Along the bottom: "Your ledger", empty until the line is confirmed.
Then the disclaimer in a bordered strip.
Then four plain sections with the title on the left and content on the right: Three countries, three sets of rules (a ruled list of Egypt, United Kingdom, United States), What it refuses to do (four lines), How well it reads so far (two large figures, 7/14 and 11/11, with a note that no language model has been called), Not there yet (five lines).
```

## 3. Dashboard, desktop

```
Design the overview screen of the app, 1360 px wide, in that style.
Header with a country switch (Egypt, United Kingdom, United States) and a language switch. Side navigation: Overview, Documents, Ledger, Set aside, Calendar, Checks.
Disclaimer strip at the top. Title: "3 lines wait for you". Under it: "Tax year 2026/27. The figures count locked entries only."
Wide panel "Set aside for tax": the figure 720.79 GBP, then one horizontal strip of all money received, split by dotted tear lines into Income tax, National Insurance, Yours to keep and Expenses, with the amounts below.
Narrow panel "Waiting for you": three lines in blue with date and amount.
Full-width panel "Income by currency": one row per currency (GBP, USD, EUR) on a shared scale, thin near-black columns for the months April to March, a small blue ring on a month that has an unconfirmed line.
Two panels at the foot: "Latest conversions" (date, original amount, rate, home amount) and "Next dates" (date, what is due, when it applies).
```

## 4. Checking a document, phone

```
Design a phone screen, 390 px wide, in that style.
Top: the photo or PDF of a statement. Under it a panel "What was read" with fields drawn as writing on ruled lines, not as boxes: Date, In or out, Amount, Currency, Description. Copied values are blue. A value the person changed is near-black and bold. A value the page does not support is empty with a dashed red line and the note "No amount the page supports".
Main button "Confirm line". A bar at the foot of the screen with Overview, Documents, Ledger, Set aside, Calendar.
```

## 5. Arabic

```
Make a right-to-left Arabic version of this screen. Mirror the layout, the navigation and the direction of arrows. Use IBM Plex Sans Arabic with a line height of 1.75. Keep amounts and currency codes left to right with Western digits. Headline of the website: "الدخل بالدولار، والضريبة في بلدك". Title of the dashboard: "أسطر بانتظار المراجعة: 3".
```

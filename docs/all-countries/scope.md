# Scope

Asked for on 27 December 2026. The decisions are in [the ADRs](../adr/README.md), 0025, 0026 and 0030 to 0040.

## The goal

A freelancer in any country, paid in any currency, sees how much to keep aside for tax and when to pay it, by the law of that country and with the source beside it. They get first suggestions, reminders where they look, and a way to a real accountant.

## In

1. Every country can be chosen, with one of three levels: from official sources, general estimate, currency and dates only.
2. Every currency in use, for entries and as a home currency.
3. Real rates from the authorities' own pages, one file for each country and tax year.
4. A percentage of the person's own, where the law is not worked out.
5. Exchange rates from two public sources, offered and never imposed. Done on the server and the web. The phones come next.
6. Suggestions with a source, and a request to an accountant.
7. Reminders: calendar, phone, web, email.
8. A Countries page in the admin panel.
9. Correct or remove an entry on every screen, and a question when a payment looks counted twice.
10. All of it on the web, Android and iPhone.

## Out, for now

- Filing a return or paying a tax.
- Tax residence, treaties, and tax paid in another country.
- Family allowances and most deductions. Each pack lists what it leaves out.
- US states and other regions with a tax of their own.
- A marketplace, or paying an accountant in the app.

## Not ours to do alone

Hosting, the two app stores, sending real email and push, and finding real accountants need the owner's accounts and decisions. The code is built behind empty settings and works on staged data until then.

> Estimates only. No accountant has reviewed any country.

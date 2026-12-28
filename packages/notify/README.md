# Reminders and codes

Which channel sends a reminder, when to stop, and how many text-message codes one number may ask for.

`ReminderSender` tries a second channel when the first fails, stops calling a dead one, and cannot pass its spending cap even when sends run at once. `OtpShield` limits codes by number, address and country.

`calendarFile` writes dates as a calendar file, which the server gives out. It holds what the caller passes and knows no money and no people.

**Nothing is sent.** The channels are test doubles, and there is no code sign-in.

**Check it:** `npm test`

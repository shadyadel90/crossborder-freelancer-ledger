# Reminders and codes

Which channel sends a reminder, when to stop, and how many text-message codes one number may ask for.

`ReminderSender` tries a second channel when the first fails, stops calling a dead one, and cannot pass its spending cap even when sends run at once. `OtpShield` limits codes by number, address and country.

**Nothing is sent.** The channels are test doubles, and there is no code sign-in.

**Check it:** `npm test`

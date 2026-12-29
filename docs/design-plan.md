# Design plan

How the app should look, behave and speak, and why. Read this before changing a screen.

The treatments and prices in the practice version come from the clinic's printed menu. Patients, staff, visits and payments are made up, and numbers such as the discount limit are examples.

## The idea

A small clinic runs its day from one web app: who is coming, who is being treated, who has paid, and whether the money is right at closing time. It must be easy for people who do not like software, and need very little maintenance.

In one line: the calm of a good hotel front desk, with the clarity of a bank statement.

## Look and feel

- White background, soft grey work areas, dark brown text, bronze for the main button. Gold is decoration only.
- Jost for everything people read and type. The serif, Cormorant, is for page titles only.
- Show, don't describe. Dates, counts, people and progress are drawn as objects (a calendar leaf, coloured counters, punch dots), not written as sentences.
- A page opens on what is happening now. Everything else is smaller and nearby.
- Familiar beats clever: normal menus, lists and buttons that look the same on every screen.
- No boxes inside boxes, no see-through panels, no decoration on working screens.
- On a computer everything is a little smaller, so a whole clinic day fits on one screen. On a phone or tablet, buttons are at least 44 px high. No text is under 13 px.
- A phone gets its own layout, not a squeezed computer page: the main pages in a bar at the bottom (the rest under More), one 16 px edge for everything, names on the first line and details below. Tablets and computers keep the menu at the top or the side. `checks/phone.js` measures this.
- Buttons react the moment they are pressed. Movement is short, shows that something changed, and is off for people who switch animations off.
- A message about a mistake goes away as soon as somebody starts to correct it.
- Easy undo for small slips, instead of asking "Are you sure?".

### Colours

Colours work like a traffic light in earthy tones, always with a word next to them.

| Colour | Means |
|---|---|
| Green | Done |
| Orange | Waiting |
| Bronze | In treatment |
| Red | Not paid, or something is wrong |
| White | Coming up |

## Who sees what

One app, one address, one login per person. The login decides which pages and buttons appear. In the real app the server must enforce these limits, not only hide buttons.

| | Owner | Front desk | Doctor or nurse | Aesthetician |
|---|---|---|---|---|
| Opens on | Today | Appointments | My day | My day |
| Today, with money and approvals | Yes | No | No | No |
| Appointments | All | All | Own | Own |
| Patients | Details, packages, spending | Details, packages | Name, birthday, medical notes | Name, sessions, a warning to ask first |
| Mobile numbers | Yes | Yes | No | No |
| Medical notes | No | No | Yes | No |
| Prices and checkout | Yes | Yes | No | No |
| Daily close | Checks and closes | Counts the cash | No | No |
| Reports | Yes | No | No | No |

## Words

Say Owner, Front desk, Doctor or nurse, Aesthetician. A visit is only ever Coming up, Waiting, In treatment, Not paid, Done or No-show.

Say who does it, what to tap, and what happens next. Keep it to two short sentences.

## The pages

| Page | Its job |
|---|---|
| Today | The owner knows in ten seconds how the day is going and what needs an answer. "Needs you now" is a person or money waiting. "Can wait" is the rest |
| Appointments | Book a caller while they are still on the phone. If a person, room or machine is taken, the app says so and offers the nearest free times |
| Patients | Know who is in front of you. A package works like a punch card |
| Checkout | Take the right amount in under a minute: cash with change, GCash, card, bank transfer or a mix |
| Daily close | Finish the day knowing the money is right: unpaid visits, cash, card and GCash, invoice numbers |
| My day | A nurse or aesthetician sees their own patients: who is here, who is next, which room |
| Reports | Look back over a day, week, month or chosen dates. The one dark page, so it feels like a different room |

## Booking and moving

- **Several treatments** for one patient follow each other without a break. The form shows the time and the person for each one, and the 15 minutes between patients only count between two different patients.
- **Whoever treats is told about changes.** The app remembers the day as each person last saw it and compares it with the day as it is now: new, moved, another room, given to somebody else or cancelled. It shows under "New for you" on My day, and the front desk sees whether it was read.

- There is one way to book, for a call, a message or somebody at the door. After the time, the front desk taps how the patient booked: Referral, Facebook, Instagram, Google Maps or Walk-in. A new patient needs one, a returning patient may skip it.
- The name field is a list: open it or type a few letters, and choose the patient. Somebody who is not in it is added on the spot.
- The calendar has one column for each person or one for each room.
- A walk-in who starts within half an hour is checked in straight away.
- **15 minutes stay free between two patients of the same person.** Treatments of one patient follow each other without a gap.
- **An appointment can be dragged** to another time, person or day. On a phone, hold it for a moment first. It snaps to 15 minutes, turns red with the reason when it does not fit, and can be undone. The Move button does the same for a keyboard or the list.

## Several treatments in one visit

- One booking, one check-in, one bill. Each treatment keeps its own person, room, start and end.
- Moving one treatment moves the ones that belong to it. One of them can be cancelled or added later.
- When one treatment ends, the next person sees that the patient is ready. The bill is ready to pay after the last one.

## Start and end

- The person who treats taps Start treatment and End treatment, and a clock runs in between. The front desk can tap for them if they forget.
- Reports compare the planned time with the usual time, which is the middle one of all visits, so one forgotten tap does not spoil it.

## How a visit gets paid

Nobody marks a visit as paid. Someone records the money received, and the visit becomes paid once the full amount is in.

| Step | Who | What happens next |
|---|---|---|
| Arrived | Front desk | The person treating them sees it on My day |
| Treated | Nurse, aesthetician or front desk | The visit turns red and appears under Ready to pay |
| Paid | Front desk or owner | The visit turns green |
| GCash or transfer checked | Owner | It counts as money received |
| Day closed | Front desk counts, owner closes | The day is locked. Corrections are new entries |

- A GCash, card or bank payment can carry a photo: chosen, taken or pasted, now or later. For GCash and bank transfers, a photo or the last 4 digits is enough.
- A photo is not proof. The owner still looks for the money in the clinic's own account. The same photo cannot be used for two payments.
- A package visit uses one session and charges nothing.
- The bill has three steps: check the bill, take the payment, write the invoice number.
- A patient can pay before the treatment, or leave a deposit.
- If they cancel or do not come, their money never disappears. It waits in Checkout under "To sort out" until it is given back or used for the next visit.
- A second tap never takes a second payment, and an amount that is not a clear number is refused instead of guessed.
- After the day is closed nothing in it can change. Questions about money wait until the next day.
- A discount can be any percentage or any amount in pesos. What counts is the money taken off, so typing pesos cannot get around the limit.
- An offer is a final price. It can never get another discount, and a discount on a mixed bill counts only for the rest.
- A small discount needs only a reason. A bigger one is sent to the owner, and nobody waits: the patient pays the lower price now, and if the owner says no, only the difference is left to pay.

## Messages and notes

- **WhatsApp needs a yes.** When a patient gives a number, the front desk asks two separate questions: reminders, and offers. Only people who said yes to reminders can be sent one. Everybody else is called or asked first. The patient can change their mind at any time.
- The practice version sends nothing. The real one needs a WhatsApp Business number, message texts approved by WhatsApp, and a small cost per message.
- **From the owner.** The owner can ask the front desk to call somebody, and the front desk also hears when the owner books, moves or cancels. It stays on the Appointments page until it is done, and the owner sees the answer. When the owner says no to a discount or a refund, the reason goes to the front desk too, because they have to explain it.

## How things connect

If the app names a person, a visit or an amount, it can be opened, and it opens the same thing everywhere. A warning opens the exact place to fix it. Back always returns to where you came from.

## Reports

- An unfinished month is compared with the same days of the month before, so it is fair.
- Every total is added up from the same list of payments, so they always agree. Money not checked yet is shown apart.
- "How they booked" counts a booking once, even with several treatments, and shows the money it brought.
- Every chart can be shown as a table.

## The guide

Each role has its own guide, about a minute per chapter. All words are in `prototype/guide.js`, with notes on how to write a step.

- Each chapter starts on the person's first page and leads through the menu, so they learn the way there.
- If the light is on it, it works. People try what they see, so Undo really undoes. What was only tried is put back at the next step.
- The page scrolls slowly and the light glides, so it is clear where to look.
- A chapter runs on made-up data and puts everything back. The real app must never use real patients for this.
- Online booking has two chapters: one for the owner (what patients can choose, and the link) and one for the front desk (a request comes in).
- The guide is offered at the first sign-in, and can be started again from the Guide page.

## Sounds

Taps, menus and moving through the guide are silent. Only a result is heard: something saved or paid, an undo, a missing answer, a finished chapter. Sounds are soft, low and made by the browser. A small speaker icon beside Guide switches them off.

## Before a change is finished

- It works on a phone, a tablet and a computer, with long names and large amounts.
- Every visible button does something.
- It can be used with a keyboard, and the text is easy to read.
- `checks/run.sh` passes. It repeats every fault that testers found (`testers.js`), and taps hundreds of random buttons in every role (`monkey.js`) while it compares the day's money on three pages.

## The menu
About 85 treatments in 16 groups, 29 packages of 5 or 10 sessions, and the year-end offers. They live in one list, `MENU` in `prototype/data.js`, so a price is changed in one place.

- **Choosing a treatment:** what this patient usually has comes first. Then search, or open a group.
- **Some prices are only a start.** A tattoo or a scar depends on its size, so the front desk types the final price on the bill. Going below the menu price is a discount. A pimple injection is counted by the piece.
- **A year-end offer can hold more than one thing.** Each treatment in it gets its own punch card, and so do the free LED sessions.
- **Doctor's treatments need an assessment and a signed consent first.** The booking says so, and patients cannot book them online.
- **Not on the menu, so still a guess:** the consultation fee, most durations, who does which treatment, which machine it needs, how long a package stays valid, and products.

## Online booking

Patients book from one link. The clinic puts that link on its Google Maps profile, and it also works on Facebook, Instagram and Viber.

- **The patient** chooses a group, a treatment, a day and a time, then types a name and a mobile number. No account, no password, no payment.
- **Only times that really work are shown.** The right person, room and machine must all be free, at least two hours from now and up to four weeks ahead.
- **The time is kept straight away, but it waits for a yes.** It arrives at the front desk as "Booked online" and "Not confirmed". One button confirms it and copies a message for the patient.
- **Two people with the same name are never mixed up.** If the name is known but the number is new, the front desk is asked if it is the same person.
- **One number can wait for three answers at most,** so nobody can fill the calendar.
- **The patient never learns anything about other patients,** or whether their own number is already on file. Only the front desk sees that.
- **The owner decides** which treatments can be booked online, whether prices show, and can close online booking with one switch.

The link in the practice version is an example. It goes on Google Maps only when the real app saves bookings, because until then nobody would receive them.

## Next

1. The people who will use it try the practice version, and we fix where they get stuck.
2. Then the real app: saved data, real sign-in and automatic backups. Few moving parts, with hosting that someone else keeps running.
3. Then, in this order:
   - **Real WhatsApp messages.** Reminders first, then offers to those who agreed.
   - **Signing the consent form.** When a patient arrives, new or already on file, the front desk hands over a tablet. The patient sees only their own form, reads it, signs with a finger and hands it back. The tablet then locks until staff unlock it.
   - **The menu, for owners.** Change prices, add or hide treatments, and choose what patients see online. Add an offer with its price, dates and what is in it. A new price counts for new bookings only, and old bills keep the old price.
   - **Stock.** What is on the shelf, what is running low, and what each treatment uses.
4. Later: staff and commissions, expenses, and an Excel file for the accountant.

Patient data belongs in a locked database. It never goes in this repository.

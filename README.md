# Clinic management system

A practice version of an app for running one clinic: appointments, patients, checkout, daily close, reports, and a guide for each role. The treatments and prices are the clinic's own menu. Patients, staff and payments are made up, and nothing is saved.

## Open it

Open `prototype/index.html` in a browser. Tap a name, then any four numbers. There is nothing to install.

## What is where

| File | What it holds |
| --- | --- |
| `prototype/index.html` | The empty page and the icons |
| `prototype/app.js` | How everything works |
| `prototype/app.css` | How everything looks |
| `prototype/data.js` | The menu, and the made-up patients and appointments |
| `prototype/guide.js` | Every word of the guides, with notes on how to write one |
| `docs/design-plan.md` | How it should look, behave and speak, and why |
| `checks/` | Opens the app in a browser and clicks through it. Run `checks/run.sh` |

## Rules

- Never put real patient details, passwords or keys in this repository.
- In the app, say Owner, Front desk, Nurse, Doctor or Aesthetician.
- Colours mean one thing: green done, orange waiting, brown in treatment, red not paid.
- Show things instead of describing them, and keep every sentence short.

## Not built yet

Saving data, real sign-in and backups. This version shows how the app should work.

The fonts (Cormorant and Jost) are under the SIL Open Font License, see `prototype/fonts`. The clinic's logo belongs to its owner.

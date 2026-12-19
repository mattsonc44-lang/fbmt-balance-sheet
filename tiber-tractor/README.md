# Tiber Tractor Co. — Service Work Orders

An entry system that matches the paper Tiber Tractor work order. You can:

- **Pick the customer** from the customer list (type a few letters of the company, contact or phone number), or add a new one. Before adding, it warns you if the customer looks like one already on file (same phone number or a similar name).
- **Fill in the machine.** Once a customer is picked, their machines from earlier work orders show up as buttons, so one tap fills in make, model, year, serial and motor number.
- **Enter parts** by typing, or tap **Speak a part** and say it, for example:
  - "2, part number AR 12345, hydraulic filter, at 24.50"
  - "oil filter, 18.99"
  - "a fan belt for 32 dollars"

  The spoken part lands on a line you can check and correct.
- **Work done**: type it, or tap **Dictate** and talk. Each dictation adds a new sentence.
- **Outside work, diagnostic tool fee and total service.** Total parts and total due work themselves out.
- **Print** a copy laid out like the paper form.
- **Search Records** by everything, customer, part, work done or machine/serial. Every word you type must match, in any order.
- **Customers** screen: each customer's service history, edit details, and **merge duplicates** (moves the duplicate's work orders over, then deletes it).

Work orders are numbered automatically, starting at 1001.

---

## Part 1: Set up the database (Supabase, one time, about 10 minutes)

This app gets its **own** Supabase project, separate from any other app.

1. Go to https://app.supabase.com → **New project**. Name: `tiber-tractor`, region: US West.
2. **SQL Editor → New query**, paste the whole of `supabase-schema.sql`, and click **Run**.
3. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up", so nobody can make their own account.
4. **Authentication → Users → Add user → Create new user**: add an email and password for each person at the shop who will use it (tick "Auto Confirm User").
5. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key into `public/config.js`:
   ```js
   window.SUPABASE_URL = 'https://abcdefgh.supabase.co';
   window.SUPABASE_ANON_KEY = 'sb_publishable_...';
   ```
   This key is safe in the browser: the database only answers people who are signed in.

## Part 2: Put it online (Netlify)

Put the contents of this `tiber-tractor` folder in its own GitHub repository, then in Netlify go to **Add new site → Import from GitHub** and pick that repository. `netlify.toml` already holds the build settings.

(If you would rather keep it inside an existing repository, set Netlify's **Base directory** to `tiber-tractor`.)

To build by hand instead:
```bash
npm install
npm run build
```
Then drag the `dist/` folder onto https://app.netlify.com.

## Part 3: Add it to a phone or tablet home screen

- **iPhone/iPad:** open the site in Safari → Share → **Add to Home Screen**
- **Android:** open it in Chrome → ⋮ menu → **Install app**

## About voice entry

- It works in **Chrome, Edge and Safari** (iPhone/iPad included). Firefox does not support it, so the mic buttons are hidden there.
- The first time, the browser asks to use the microphone. Allow it.
- The site must be on **https** (Netlify sites are).
- If the mic button doesn't work in the home-screen version on an iPhone, open the site in Safari instead. Or tap into the box and use the **microphone key on the keyboard**, which works everywhere.

## Files

```
tiber-tractor/
├── public/config.js        Supabase URL + key go here
├── public/icons/           App icons (rebuild: python3 scripts/make-icons.py)
├── src/App.jsx             Sign-in, tabs
├── src/WorkOrderForm.jsx   The work order (customer, machine, parts, work done, totals)
├── src/PrintSheet.jsx      Printable copy in the paper form's layout
├── src/SearchView.jsx      Search Records
├── src/CustomersView.jsx   Customer list, history, merge duplicates
├── src/CustomerPicker.jsx  Type-ahead customer chooser
├── src/CustomerModal.jsx   Add / edit customer with duplicate warning
├── src/partParser.js       Turns a spoken phrase into qty / part no. / description / price
├── src/speech.js           Browser speech recognition
└── supabase-schema.sql     Run once in Supabase SQL Editor
```

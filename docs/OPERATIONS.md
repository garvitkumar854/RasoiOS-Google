# Running RasoiOS

Everything here is done in the browser unless it says otherwise.

## Every day, about five minutes

Open **/admin**. The overview shows what needs you:

| Box | What to do |
|---|---|
| Waiting for approval | Check the name and phone, then approve or reject |
| Plan requests | The owner chose a paid plan. Check that their money arrived, then record it |
| Ending within 7 days | Call the owner before the plan ends |
| Not used for a while | Ask if they need help. The number of days is set in **Platform** |
| Free plan limits | See "Limits and when to upgrade" below |
| Last daily job | Should be less than a day old |

## Plans and trials

| Situation | What happens |
|---|---|
| New restaurant chooses a paid plan | A free trial starts (14 days unless you change it in **Plans**). One trial for each owner's email, even if the restaurant is deleted |
| Second restaurant of the same owner | Starts on the free plan. The paid plan waits for payment |
| 7, 3 and 1 days before the end | The owner sees a notification |
| End date passes | 3 extra days, then the workspace becomes read-only. They can still look, export and back up |
| Owner asks for a paid plan | Nothing changes until you record the payment |
| You record a payment | The plan starts at once. Renewing the same plan early adds the new period after the old one. During a trial, or when the plan changes, the new period starts today |

**To record a payment:** Admin → Restaurants → open it → "Record a payment". The payment reference helps later if there is a question.

Other choices in the same place: extend the trial, send a notification, suspend, delete. Deleting removes the menu, orders, customers and files for good, so download a backup first.

Changing a plan in **Admin → Plans** shows on the website at once. If you lower a limit, restaurants above it keep what they have but cannot add more.

### What each plan includes

Every plan has three limits (tables, staff accounts, dishes; empty means unlimited) and a set of features you switch on or off in **Admin → Plans**:

| Feature | When it is off |
|---|---|
| QR ordering | Guests can read the menu but not order from the phone |
| Live kitchen board | The Kitchen screen shows an upgrade note. Orders still work from the Orders screen |
| Call-waiter button | The button is hidden on the QR menu |
| Offers and discount codes | New offers cannot be made. Offers already made keep working until they end or are switched off |
| Customer list | The Customers screen shows an upgrade note |
| Full reports and exports | Reports show an upgrade note, and the dashboard shows 7 days only |
| Your brand | The QR menu uses the RasoiOS colour and shows "Powered by RasoiOS"; only the Classic and Minimal QR cards print |
| Backups and restore | The Backups screen shows an upgrade note |

Waiter ordering, GST bills, receipts, payments and today's dashboard are in every plan.

When `0005_features_calls.sql` ran, the four built-in plans were renamed Free, Starter, Growth and Premium and given the features above, but **only if you had not edited them**. Prices did not change. Restaurants on the Free plan now have QR ordering only; switch more features on for Free if you want them to keep offers, customers or reports.

## Guests calling a waiter

Guests tap **Call waiter** on the QR menu and choose waiter, bill, water or cutlery. Staff who can see tables get a chime, a message with **On my way**, a ringing bell at the top of the screen, and a glowing table on the dashboard and the Tables screen. **On my way** tells the guest someone is coming; **Done** closes the call.

- A guest who asks again after a minute reminds the staff. Quicker taps change nothing, and one table can make at most six new calls in ten minutes.
- Calls older than three hours drop off the screens. They are deleted after 30 days.
- To turn the button off: **Settings → QR menu → Call-waiter button**.

## Passwords

No email is sent, so people get a temporary password and choose their own when they sign in.

| Who forgot | Who helps |
|---|---|
| Staff | The owner or admin of the restaurant: Staff → menu → New password |
| Owner | You: Admin → Restaurants → open → New password for the owner |
| Someone who works at two restaurants | You: Admin → Accounts |
| You | On your computer: `npm run admin:create -- you@example.com` |

Before giving an owner a new password, make sure it is really them. Call the number you already have.

## Backups

**What is automatic:** each restaurant gets a weekly backup, spread over the week by the daily job.

| Kind | Kept |
|---|---|
| Automatic | last 3 |
| Made by the owner | last 5 |
| Before a restore | last 2 |
| Archive of old orders | always |

**What you should know:** these files live in the same Supabase project as the data. If the project is lost, they are lost too. Supabase's free plan has no backups of its own. So:

- Ask owners to download a backup now and then.
- Once a week, save the whole database to your own computer. You need the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) and Docker. Copy the connection string from **Connect** in the Supabase dashboard:

  ```
  npx supabase db dump --db-url "your-connection-string" --data-only -f rasoios-data.sql
  ```

**Restoring one restaurant:** Backups → Restore. It shows what is inside first, saves the present data, then replaces everything. A file only fits the restaurant it came from. Staff accounts and photos are not inside.

**Old orders:** after 90 days (change it in Admin → Platform), order details move to a file in Backups. Bills, payments, reports and customers stay. The order's dishes are then only in that file, so never delete archive files.

## Limits and when to upgrade

My estimate for 20 restaurants with 80 orders a day each. Real use will differ, so look at the real numbers each week. Limits change too: check the [Supabase](https://supabase.com/pricing) and [Vercel](https://vercel.com/docs/limits) pages.

| Free limit | Estimate | Where to look |
|---|---|---|
| Database 500 MB | about 60 MB a month, held down by archiving | Admin overview |
| Image and backup storage 1 GB | about 210 MB of images, plus backups | Admin overview |
| Data sent 5 GB, plus 5 GB from cache, a month | the one to watch; mostly menu photos | Supabase → Usage |
| Live connections 200 | one for each open staff screen, about 80 | Supabase → Usage |
| Live messages 2 million a month | about 1.3 million | Supabase → Usage |
| Vercel: 1 million calls, 100 GB a month | far below | Vercel → Usage |

**When a number passes 70%:**

1. **Upgrade Supabase to Pro** in its dashboard. You get much more room, daily backups, and the project is never paused. No code changes and no moving.
2. If photos use most of the data, put a CDN such as Cloudflare in front of the `media` bucket and set `VITE_MEDIA_BASE_URL` in Vercel to its address, then redeploy.
3. To hold the database down for longer, lower "Archive orders after days" in Admin → Platform.

For hundreds of restaurants, see "Growing" in [ARCHITECTURE.md](ARCHITECTURE.md).

## The daily job

Vercel starts `/api/cron/daily` once a night, at about 3 am in India. It ends plans that ran out, sends reminders, closes forgotten orders, saves daily totals, archives old orders, makes weekly backups and removes unused photos. It also keeps the free Supabase project from being paused for lack of use.

If it misses a night, nothing breaks: the next run catches up, and end dates are checked on every order anyway. To run it yourself: Vercel → Settings → Cron Jobs → Run.

## Common problems

| What you see | Likely reason | What to do |
|---|---|---|
| "RasoiOS is not connected to a database yet" | The two `VITE_` names are missing | Add them in Vercel, then **redeploy**. They are read when the site is built |
| `/api/health` shows an error | Wrong secret key, or an SQL file was not run | Compare with SETUP parts 1 and 3 |
| Nothing works, and Supabase says "Paused" | A week without use on the free plan | Press **Restore** in Supabase, then check the daily job |
| The kitchen updates only every 20 seconds | The live connection is blocked, by the Wi-Fi or by a limit | Reload. Then check Supabase → Realtime and its usage |
| No sound in the kitchen | Browsers allow sound only after a tap | Tap **Sound off** once on that screen, so it changes to on |
| "This QR code is no longer valid" | The code was replaced, or turned off for that table | Print the code again from Tables |
| "This menu is not available" | The restaurant is suspended, or the link is wrong | Check it in Admin → Restaurants |
| Guests can read the menu but not order | QR ordering is paused, it is outside opening hours, the plan has ended, or the plan does not include QR ordering | Settings → QR menu, Opening hours, Subscription, or Admin → Plans |
| No **Call waiter** button on the QR menu | It is turned off, the plan does not include it, or the plan has ended | Settings → QR menu, or Admin → Plans |
| "Your plan does not include …" or "Your … plan includes up to …" | The plan's features or limits | Choose a bigger plan, or change the plan in Admin → Plans |
| New prices take a minute on guests' phones | The menu is kept for a short time to save data | Wait. The right price is always used for the order |
| "Too many attempts" | Protection against guessing and spam | Wait 15 minutes to an hour |
| A bill must be written off (staff meal, guest left) | | Make an offer for 100% and apply it to the bill. It closes at zero and shows as a discount in reports |
| "The daily job" is red in /admin | `CRON_SECRET` is missing or was changed | Set it in Vercel and redeploy |

Error details: Vercel → Logs for `/api`, Supabase → Logs for the database.

## Updating the app

1. If the update has a new file in `supabase/migrations/`, run it in the SQL Editor first.
2. Push to a branch, try the preview, then merge.
3. To undo code, use Instant Rollback in Vercel. Database files are not undone by this.

## Changing a secret key

Make a new secret key in Supabase → API Keys, put it in Vercel as `SUPABASE_SECRET_KEY`, redeploy, check `/api/health`, then delete the old key. Do this at once if the key was ever shared or pushed to GitHub.

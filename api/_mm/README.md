# Meter Maids

The household chore app at **pkworks.co/meter-maids**, for Lauren and Phil. It is private: every page and every piece of data needs the household password. Search engines are told not to index it, and it is not linked from the PK Works site.

It has its own database (a Supabase project used only by Meter Maids) and its own notification keys. Nothing is shared with SignalDesk.

## Files

- `api/meter-maids.js`: the server. It shows the password page or the app, saves and loads the data, sends notifications, and sends the morning reminder and the emails.
- `api/_mm/app.html`: the app itself (layout, styles and logic). Edit this file to change the app. Files in `api/_mm/` are not served to the public; the server sends this one only after sign-in.
- `api/_mm/schema.sql`: the database setup. Run it once in the Supabase SQL editor.
- `meter-maids/`: the icons and the home-screen manifest (public, no data in them).
- `meter-maids-sw.js`: shows notifications on the phone (public, no data in it).
- `vercel.json`: sends `/meter-maids`, `/meter-maids/login` and `/meter-maids/logout` to the server, and calls the scheduler at 12:00, 13:00, 19:00 and 20:00 UTC every day. Only the runs that land in the 8 am or 3 pm Eastern hour send anything, so the times stay put through daylight saving changes. A note in the data (`system/sent`) stops the same reminder going out twice in a day.

## Settings (Vercel → pkworks-site → Settings → Environment Variables, Production)

| Name | What it is |
| --- | --- |
| `MM_PASSWORD` | The household password. Changing it doesn't sign anyone out; change `MM_SECRET` too to do that. |
| `MM_SECRET` | Signs the "stay signed in" cookie. Changing it signs everyone out. |
| `MM_SUPABASE_URL` | The Meter Maids Supabase project's URL. |
| `MM_SUPABASE_SECRET_KEY` | That project's secret key (`sb_secret_…`) or legacy `service_role` key. Server only. |
| `MM_VAPID_PUBLIC_KEY`, `MM_VAPID_PRIVATE_KEY` | Notification keys. Changing them turns off notifications on every phone until they're turned on again. |
| `CRON_SECRET` | Lets Vercel's daily job send the reminders. |
| `MM_RESEND_API_KEY` | A Resend API key made just for Meter Maids (not SignalDesk's). |
| `MM_EMAIL_FROM` | The sender, for example `Meter Maids <meter-maids@pkworks.co>`. The domain must be verified in Resend. |
| `MM_EMAIL_LAUREN`, `MM_EMAIL_PHIL` | Where each person's morning and weekly emails go. |

Redeploy after changing a setting.

## The daily split

Each day, each person checks in with their energy (1 to 10), and Meter Maids splits the chores that are due between the two of them.

- **Groups.** Chores that come up every 1 to 4 days are daily, weekly and every 2 weeks are weekly, monthly and longer are monthly.
- **What each energy gets:**

  | Energy | Gets |
  | --- | --- |
  | 1–2 | 3 daily tasks, the bare minimum |
  | 3 | 4 daily tasks |
  | 4 | all daily tasks |
  | 5 | all daily tasks and 1 weekly |
  | 6 | all daily tasks and 2 weekly |
  | 7 | all daily and weekly tasks |
  | 8–9 | all daily and weekly tasks and 1 monthly |
  | 10 | all daily and weekly tasks and 2 monthly |

  "All" is shared between you: if you're both at 4 or more, the daily tasks are split, never doubled. If one of you checks in low after the other has taken "all", chores move over (lowest priority first) until the low check-in has what their energy promises. Chores checked off today count toward whoever did them.
- **Priority.** Each chore has a priority (top, high, normal, low), set on the chore list page or in the chore editor. Higher priority chores are handed out first, then the most overdue.
- **How long and effort.** Each chore has a time (5 minutes to 3 hours; set it on the chore list page or in the chore editor) and an effort (easy, medium, big job, in the chore editor). Library chores start with a guess, and chores without a time use their effort (easy 10 min, medium 20, big 45). On a rest day (energy 1 to 3), big jobs aren't handed out unless they're top priority.
- **Time for chores.** After checking in, each person can pick how much time they have: 15 min, 30 min, 1 hr, 2 hrs or No limit (the default). It counts from when it's picked (saved as `t` on `energy/<date>`), and every check-off since then uses up that chore's time. The split only hands out chores that fit the time left, so on a short day a 30-minute chore waits and shorter ones come up instead. Picking again later (say, a free half hour in the evening) starts the count over and splits that person's unfinished chores again. Swap only offers chores that fit; Take still works for a longer one, with a heads-up.
- **One person only.** A chore set to "Lauren only" or "Phil only" is only ever on that person's list. If it doesn't fit their energy that day, it waits.
- **No doubles.** The split is saved for the day (`plan/<date>` in the data), so each chore is on one list at most. Someone who hasn't checked in yet is counted at a 5 so their share is held for them; nothing is put on their list until they check in.
- **Done means done.** A chore checked off today isn't handed out again until it's next due by its schedule (a daily chore, the next calendar day).
- **The Today list has tabs:** All (everything due today, with whose list each is on), Phil, Lauren, Unassigned (nobody has it yet), Completed (checked off today, and by whom), Upcoming (the next 7 days) and Archived (chores taken out of rotation, with Restore). It opens on your own name. Anyone can check anything off.
- **Archive** a chore from its Edit sheet to stop it coming up; restore it from the Archived tab.
- **Doesn’t need doing today** (first option under Swap): for a chore with nothing to do, like no mail to sort or no laundry to fold. It's marked done for its schedule (`lastSkip` on the chore), so it won't come up again until it's next due, but it isn't counted as a check-off: no log entry, no notification, not in the weekly scores or email, and it doesn't use up anyone's energy. The person whose list it was on gets a chore that needs doing in its place, if one fits their energy. It shows in Completed as "Not needed today", and Undo puts everything back.
- **Changing your energy** takes back your unfinished chores and splits them again.
- **Swap** (on each of your chores) trades it for a chore nobody has, due today or in the next 7 days. The one you swapped out isn't handed back to you that day; it can go to the other person. **Take** (on chores nobody has) adds one to your list. Either way you can stretch one energy level higher: at a 4, you could take 1 weekly chore.
- The chore list page shows when each chore was last done, and by whom.

## Check-in email

At 3 pm Eastern, each person who hasn't checked in yet gets an email asking how their energy is, with buttons 1 to 10. A button opens Meter Maids and checks them in at that number (after the household password, if that device isn't signed in). It says how many chores are due and whether the other person has checked in. Each person can turn theirs off in the Notifications card at the bottom of the app.

## Notifications

Each person turns them on per device from the Notifications card at the bottom of the app. On iPhone that only works after adding the app to the Home Screen and opening it from the icon (iOS 16.4 or later). Each device chooses which ones it gets:

- a chore is given to you, or the other person takes one of yours
- the other person checks something off
- the 8 am reminder to check in, if you haven't yet (how many chores are due, the cleaner coming)
- your turn to review the chore list

## Weekly email

Every Saturday at 8 am Eastern, each person gets their own email: last week's check-offs (theirs and the other person's count), what's running late, what's coming up this week, their everyday chores, and any cleaner visits. Each person can turn theirs off, or send this week's right away, in the Notifications card at the bottom of the app. Without the four email settings, the app says the weekly email isn't set up and nothing is sent.

## Limits

- 10 wrong passwords in 15 minutes locks sign-in for the rest of those 15 minutes, for everyone.
- Signed-in devices stay signed in for 400 days, or until "Sign out of Meter Maids" at the bottom of the app.
- Supabase pauses free projects after a week with no activity. Daily use and the morning reminder keep it awake.
- Check-in links in the email only carry a name and a number; anything else in the link is dropped at sign-in.

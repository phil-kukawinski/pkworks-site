# Meter Maids

The household chore app at **pkworks.co/meter-maids**, for Lauren and Phil. It is private: every page and every piece of data needs the household password. Search engines are told not to index it, and it is not linked from the PK Works site.

It has its own database (a Supabase project used only by Meter Maids) and its own notification keys. Nothing is shared with SignalDesk.

## Files

- `api/meter-maids.js`: the server. It shows the password page or the app, saves and loads the data, sends notifications, and sends the morning reminder.
- `api/_mm/app.html`: the app itself (layout, styles and logic). Edit this file to change the app. Files in `api/_mm/` are not served to the public; the server sends this one only after sign-in.
- `api/_mm/schema.sql`: the database setup. Run it once in the Supabase SQL editor.
- `meter-maids/`: the icons and the home-screen manifest (public, no data in them).
- `meter-maids-sw.js`: shows notifications on the phone (public, no data in it).
- `vercel.json`: sends `/meter-maids`, `/meter-maids/login` and `/meter-maids/logout` to the server, and runs the morning reminder once a day at 13:00 UTC (7 am Central in winter, 8 am in summer).

## Settings (Vercel → pkworks-site → Settings → Environment Variables, Production)

| Name | What it is |
| --- | --- |
| `MM_PASSWORD` | The household password. Changing it doesn't sign anyone out; change `MM_SECRET` too to do that. |
| `MM_SECRET` | Signs the "stay signed in" cookie. Changing it signs everyone out. |
| `MM_SUPABASE_URL` | The Meter Maids Supabase project's URL. |
| `MM_SUPABASE_SECRET_KEY` | That project's secret key (`sb_secret_…`) or legacy `service_role` key. Server only. |
| `MM_VAPID_PUBLIC_KEY`, `MM_VAPID_PRIVATE_KEY` | Notification keys. Changing them turns off notifications on every phone until they're turned on again. |
| `CRON_SECRET` | Lets Vercel's daily job send the morning reminder. |

Redeploy after changing a setting.

## Notifications

Each person turns them on per device from the Notifications card at the bottom of the app. On iPhone that only works after adding the app to the Home Screen and opening it from the icon (iOS 16.4 or later). Each device chooses which ones it gets:

- a chore is given to you, or the other person takes one of yours
- the other person checks something off
- the morning reminder (what's due, what's late, the cleaner coming tomorrow)
- your turn to review the chore list

## Limits

- 10 wrong passwords in 15 minutes locks sign-in for the rest of those 15 minutes, for everyone.
- Signed-in devices stay signed in for 400 days, or until "Sign out of Meter Maids" at the bottom of the app.
- Supabase pauses free projects after a week with no activity. Daily use and the morning reminder keep it awake.

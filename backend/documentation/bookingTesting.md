# Booking module: full test plan (demo and sign-off)

Written 31 Dec 2026 against the latest `main`. It covers the whole booking module in one sequence: booking, queue, payment, chat, service, completion, loyalty and n8n, review request, cancel, reschedule, off-peak, no-show, owner substitute, breaks and notifications. Only the major cases are listed. The rules behind each step are in `bookingDocumentation.md` (section numbers in brackets). The n8n details are in `m7/n8n_testing.md` and the sentiment tests in `m7/ownerSentiment.md`.

**How to read it.** The flows run in order, and every flow says which bookings and states it starts from and leaves behind. A booking gets a label (BK1, BK2 ...) that is used again later. Do not skip a flow without reading what the next one expects.

## 0. Before you start

### 0.1 People and devices

| Who | Role | Used for |
| --- | --- | --- |
| **C1, C2, C3** | three customers | One customer may hold one booking or queue entry at a time, so three are needed. |
| **B1, B2** | two barbers of the same approved salon | B1 takes the bookings, B2 is the substitute. |
| **O** | the salon owner | Substitute, owner cancel, owner notifications. |
| Phone A | customer app (C1) | Real push and the customer screens. |
| Phone B (or a second emulator) | barber app (B1) | Requests, start, complete. |
| Postman | all other users | Use it for C2, C3, B2 and O. Keep one saved login per user. |
| MongoDB Compass | the database | Check every state, and shift times (0.4). |
| n8n editor | `http://localhost:5678` | Executions tab. |
| Mailtrap, DeepInfra dashboard | only for the sentiment alert | Optional here. |

### 0.2 Hotspot and network checklist (laptop and phone on a friend's hotspot)

1. Connect the laptop and the phones to the **same** hotspot. Find the laptop's new IP (`ipconfig`, the IPv4 of the Wi-Fi adapter). It changes with every network.
2. Put that IP in the app's API base URL (`http://<laptop-ip>:5000`) and restart the app. Open `http://<laptop-ip>:5000/api/v1/health` in the **phone's** browser: it must answer. If not, allow port 5000 in Windows Firewall, or the hotspot blocks device to device traffic (client isolation); then use a different hotspot or a USB tether.
3. Keep **n8n and the backend on the laptop with `localhost`**. Only the phone talks to the laptop IP; the backend talks to n8n on `localhost`. Do not put the laptop IP in the n8n URLs.
4. Expo push needs the internet: the hotspot must have data. **Push also needs the FCM key on Expo (Zain's open item).** Until that is done an Android push may not arrive. In-app notifications and socket events still work, so test both and look at the backend console for `Expo push receipt error` two minutes after a push.
5. The phone must be signed in once on the build you test so that its push token is saved (`users.pushTokens`). One phone, one account at a time.

### 0.3 Data and settings

1. Statuses seeded (`node scripts/seedStatuses.js`). One approved salon with B1 and B2, at least two services (for example 800 and 500 PKR, 30 and 20 minutes), and a working schedule for **today** and tomorrow that covers the next 6 hours for both barbers. Check `barberschedules`.
2. No active booking or queue entry for C1, C2, C3 (completed, cancelled or expired). Compass: `bookings` filter by `customerId`.
3. Repo-root `.env` (set by you): `M7_LOYALTY_ENABLED=true`, `M7_REVIEW_ENABLED=true`, `M7_REVIEW_DELAY_MINUTES=2` (only for testing; **120 for the real demo**), n8n URLs and secrets as in `m7/n8n_testing.md`. Sentiment is optional here. Restart the backend and read the start log: no warnings, `Server running`.
4. n8n started with `n8n_start.bat`; the loyalty and the review workflows are **Active**.
5. Open three windows you will keep looking at: the backend console, Compass (`bookings`, `notifications`, `payments`, `refunds`, `loyaltyentries`, `automationevents`), and the n8n Executions list.

### 0.4 Time tricks (so you do not wait for hours)

Some rules depend on the clock (start only at the appointment time, no-show after +10 minutes, late cancel within 60 minutes, reminder 1 hour before, safety net 4 and 2 hours before). The app books real slots, so move the **appointment** in Compass after you booked:

- In `bookings` edit `bookingDate` (UTC midnight of the Karachi date, `2026-12-31T00:00:00.000Z`), `startTime` and `endTime` (text `HH:MM`, Karachi time; `endTime` includes the 15 minute buffer). Pick a time that is free for that barber (the slot index must stay unique).
- "Start in 5 minutes" means `startTime` = now + 5 min (Karachi). "Started 15 minutes ago" means now - 15 min.
- Only change times of bookings you are testing. Never invent a booking by hand; always create it through the API first.
- Reminder test: in `notifications` find the row `APPOINTMENT_REMINDER_1H` of the booking and set `scheduledAt` to the past; the in-app job (every minute) sends it.

### 0.5 Reading the result

Every step lists **Expected** (what the API or the screen says) and, where it matters, **Check** (what must exist in the database or the notification list). A step passes only when both are right. Notification types are written in capitals. "Live" means the app updates without pulling (socket `booking:status-changed` or `new_notification`).

---

## Flow 1. The golden path (BK1, C1 with B1)

Starts with nothing. Leaves **BK1 COMPLETED** (paid, points earned), a review request, C2 free, B1 free.

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 1.1 | C1 | Open the salon, the barber, pick both services, a date (today) and read `available-dates` and `available-slots`. | Slots start on the 30 minute grid, past times are missing, `bookingFlow` is `TIMER`. Two services: duration and price are added. A time too close to closing shows only what fits (up to 60 minutes after closing). | `GET /api/customer/barbers/:id/available-dates` and `/available-slots` |
| 1.2 | C1 | Quote the booking without points (`POST /api/bookings/quote`). | `totalAmount`, `depositAmount` = 30%, no discount. | Deposit rounded to 2 decimals. |
| 1.3 | C1 | Request the slot (`POST /api/bookings`, a slot about 25 minutes ahead). | 201 `PENDING_BARBER`, `holdExpiresAt` 2 minutes ahead, `endTime` = start + durations + 15. | B1's phone: request card, push `BOOKING_REQUEST`, `booking:new-request` live. `GET /api/barber/booking-requests` lists it. |
| 1.4 | C1 | Request a second booking with any barber. | 409 `CUSTOMER_HAS_ACTIVE_BOOKING` with `details.bookingId`. | [5.3] |
| 1.5 | C2 | Open the same barber and time. | The slot is shown as "in progress, join the queue". Request it: 201 with `queued: true`, `queueId`, `position: 1`. | `GET /api/bookings/queue` shows it. |
| 1.6 | B1 | Accept BK1 before the 2 minutes end. | `PENDING_CUSTOMER`, `holdExpiresAt` 5 minutes ahead. | C1 gets `BOOKING_ACCEPTED` ("pay within 5 minutes") by push and live. B1 never sees C2. |
| 1.7 | C1 | Pay (`PATCH /:id/pay`). Tap it twice quickly. | `CONFIRMED`, appointment code, `Payment kind DEPOSIT` `SUCCESS`, amount = deposit. Second tap: `alreadyPaid: true`, same code, **one** payment. | `payments` has one DEPOSIT row. Both get the confirmation. B1's screen updates live. |
| 1.8 | C2 | Look at the queue. | C2 is told the slot is booked and to choose another slot or barber, and the queue entry is closed. The `rebook` object is returned. | `new_notification` type for queue slot taken. |
| 1.9 | C1, B1 | Open the booking chat (`GET /api/chat/:bookingId/access`, then send a message each way). | `canRead` and `canSend` true. Messages arrive live; unread count goes up and `PATCH /read` clears it. A third user (C2) is refused (`NOT_PARTICIPANT`). | [chat rules: CONFIRMED read and send] |
| 1.10 | B1 | Try to start BK1 now (appointment still ahead). | 409 `TOO_EARLY_TO_START` with `startsAt`. | |
| 1.11 | - | Time trick: make BK1 start 2 minutes ago (0.4). | | The 1 hour reminder: also test it now (0.4): C1 and B1 each get `APPOINTMENT_REMINDER_1H`, generic text. |
| 1.12 | B1 | Start BK1 with `{ "customerPresent": true }`. | `IN_PROGRESS`, `remainingAmount` = total - deposit. Without `customerPresent` you get `CUSTOMER_NOT_PRESENT`. | C1's phone updates live. |
| 1.13 | B1 | Try to start a second booking at the same time (if you have one) or take a break now. | `ANOTHER_SERVICE_IN_PROGRESS` / `ACTIVE_BOOKING_EXISTS`. | Optional, do it if a second confirmed booking exists. |
| 1.14 | B1 | Complete with `{ "customerPaid": true }`. Repeat the same request once. | `COMPLETED`, `remainingPaid: true`, `pointsAwarded` (800+500 = 13 points at 1 per 100). The repeat changes nothing. | `payments`: one `REMAINING` `CASH` row. `loyaltyentries`: one `earn:<bookingId>` row (and no second one). |
| 1.15 | n8n | Look at the loyalty path (see `m7/n8n_testing.md` section 3). | `automationevents` has `loyalty-credited:<id>`, `ACKED` then `processedStatus SENT`. n8n Executions: one successful run. C1 has **one** `LOYALTY_EARNED` ("Loyalty points added", no number in the text) and `BOOKING_COMPLETED` says "Thank you for visiting. Your visit is completed." | n8n run is green, no duplicates. |
| 1.16 | C1, B1 | Open the chat again. | Read only: `canRead` true, `canSend` false; sending is refused. | |
| 1.17 | C1 | `GET /api/bookings/:id` for BK1 right after completion. | `canReview: true`, `review: null`, `completedAt` set. | |
| 1.18 | n8n | Do **not** review. Wait for the review delay (2 minutes in test mode). | `automationevents` has `visit-completed:<id>` (`delayMinutes 2`, `dueAt`). n8n Executions shows the run **Waiting**, then it finishes at `dueAt`. C1 gets exactly **one** `REVIEW_REQUESTED` ("How was your visit?", generic text, `data.bookingId`, `data.branchId`). Nothing arrives before `dueAt`. | `processedStatus SENT`. |
| 1.19 | C1 | Write the review (`POST /api/reviews`, comment and stars). Then try again. | First: saved. Second: `ALREADY_REVIEWED`. Edit within 24 hours works. Later the label appears (`aiSentiment`, see `m7/ownerSentiment.md` 7.3 if sentiment is on). | `GET /api/bookings/:id` now shows `review`, `canReview: false`, `canEditReview: true`. |
| 1.20 | C1 | Past bookings list. | BK1 is there with `completedAt`, `review`, `canReview`, `canEditReview`. | |

**Leaves:** C1 has 13 points. C2 and C1 have no active booking. Keep BK1's ids.

---

## Flow 2. Rejected, timed out and queue handoff (BK2 to BK5)

Starts with: no active bookings. Uses C1, C2, C3 and B1.

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 2.1 | C1 | Request a slot (BK2). C2 queues for the same time. B1 **rejects BK2** with the reason "Emergency". | BK2 `REJECTED`. C1's notification says "Reason: Emergency" and carries `rebook`. C2 becomes a real request at once (BK3, `PENDING_BARBER`, new 2 minutes) and is told "moved from the queue to barber approval". B1 gets BK3 as a new request. | Reject without a reason is a 400 (3+ characters). |
| 2.2 | B1 | **Do nothing** on BK3 for 2 minutes. | BK3 `EXPIRED` (within about 10 seconds of the timer). C2 gets `BOOKING_TIMEOUT`, B1 `BOOKING_EXPIRED`. The slot is free again. | |
| 2.3 | C2 | Request again (BK4). B1 accepts. **Do not pay** for 5 minutes. | BK4 `EXPIRED`. C2 told the time ran out. | |
| 2.4 | C2 | Pay BK4 after it expired. | 409 `TIMER_EXPIRED`. | Booking stays `EXPIRED`. |
| 2.5 | C1 | Request a slot (BK5), accept it as B1, and let **C3 queue** for it. C1 does not pay. | When BK5 expires the queue moves on: C3 becomes a request. | Queue promotion also at the 10 second cron. |
| 2.6 | C3 | Join a queue for a different taken slot, then leave it (`DELETE /api/bookings/queue/:id`). | The answer has `rebook` with the same salon, barber, date and services. | |
| 2.7 | C1 | Request a slot in the past; request a time outside working hours; a barber's day off; the 31st day from today. | `START_TIME_PASSED`, `OUTSIDE_WORKING_HOURS`, `BARBER_NOT_WORKING_THIS_DAY`, and a refusal for a day beyond the 30 day window. Slot never offered by `available-slots` either. | Note the exact code you get for the 31st day. |
| 2.8 | C1 | Send two requests for the **same** slot in parallel from Postman (two tabs). | One 201, the other queues or `SLOT_NOT_AVAILABLE`. Never two active bookings (index `unique_active_booking_slot`). | |

**Leaves:** all three customers free, B1's slots free. Complete one more clean booking now (repeat 1.3 to 1.14 quickly) so you have **BK6 CONFIRMED** (C1, start in about 2 hours, mark its id). Create **BK7 CONFIRMED** the same way for C2 (start in about 2 hours 30 min), and **BK8 CONFIRMED** for C3 (about 3 hours). These three feed Flows 3 and 4.

---

## Flow 3. Cancellation and the deposit (BK6, BK7, BK8 and fresh requests)

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 3.1 | C3 | New request (BK9, status `PENDING_BARBER`), then **cancel** with a reason. | `CANCELLED`, `depositForfeited: false`, nothing charged, slot free, `rebook` returned. | B1's request list no longer shows it. |
| 3.2 | C3 | New request, B1 accepts (`PENDING_CUSTOMER`), C3 cancels before paying. | Same: nothing lost. | |
| 3.3 | C1 | Open the cancel screen for BK6: `cancellation-eligibility` and `calculate-refund`. | `eligible: true`, `forfeitsDeposit: true`, `forfeitedAmount` = the deposit, `isLateCancel: false`. | The warning text shown before confirming. |
| 3.4 | C1 | Cancel BK6 (more than 60 minutes ahead) with a reason; also try with an empty reason. | Empty reason: 400. Cancel: `CANCELLED`, `depositForfeited: true`, `forfeitedAmount`, **no** refund record. | `payments`: the DEPOSIT row has `forfeitedAt`. `refunds`: nothing. |
| 3.5 | B1, O | Look at notifications. | B1 `BOOKING_CANCELLED` with the reason; **owner** `OWNER_BOOKING_CANCELLED` (`isLateCancel: false`). The slot is free (`available-slots`). C1's 1 hour reminder is cancelled. | |
| 3.6 | C1 | `refund-status` and `cancellation-details` for BK6. | `NOT_REFUNDABLE`, `payment.depositForfeited: true`. | |
| 3.7 | C2 | Late cancel: shift BK7 to start in 40 minutes (0.4), then cancel. | `isLateCancel: true`, reason stored with `LATE_CANCEL:` (the message shown to B1 has no prefix). Deposit forfeited. | Owner notification has `isLateCancel: true`. |
| 3.8 | C1 | Try to cancel the completed BK1, and cancel BK6 a second time. | `ALREADY_COMPLETED` and `ALREADY_CANCELLED` (HTTP 409). | `ALREADY_STARTED` is tested in 5.1. |
| 3.9 | C1 | Try to cancel someone else's booking id. | 404. | |

**Leaves:** BK6, BK7 cancelled, BK8 still CONFIRMED (C3, still about 3 hours ahead: do not move it yet), C1 and C2 free.

---

## Flow 4. Barber reschedule (new bookings BK10, BK11, BK12, BK8)

Use fresh CONFIRMED bookings at least 90 minutes away: BK10 (C1), BK11 (C2) and BK8 (C3, shifted back to about 3 hours ahead if you moved it).

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 4.1 | B1 | Reschedule BK10 to a later time **without a reason**. | 400 `VALIDATION_ERROR`. | |
| 4.2 | B1 | Reschedule BK10 to a time inside the next 55 minutes, a time outside working hours, a time in a one-off break, or the same time. | `NEW_TIME_TOO_SOON`, `OUTSIDE_WORKING_HOURS`, `BARBER_ON_BREAK`, `NEW_TIME_SAME_AS_CURRENT`. | |
| 4.3 | B1 | Reschedule BK10 to a valid time with reason "Emergency". | BK10 `PENDING_CUSTOMER_RESCHEDULE`, proposed date and times stored, `holdExpiresAt` 5 minutes ahead. | C1: `RESCHEDULE_REQUESTED` with `data.reason`, `data.proposed`, `data.expiresAt` (push and live). |
| 4.4 | C2 | Look at both the old and the new time of BK10. | **Both** are shown as booked. | `available-slots` |
| 4.5 | C1 | Try to cancel BK10 now. | 409 `RESCHEDULE_PENDING`; the eligibility screen says to answer the barber. | |
| 4.6 | C1 | Accept (`{"action":"ACCEPT"}`). | BK10 `CONFIRMED` at the new time, **no new payment**, same deposit. The old time is free, the reminder moved. | B1: `RESCHEDULE_ACCEPTED`. `payments`: still one deposit row. |
| 4.7 | B1 | Reschedule BK11, C2 **rejects**. | BK11 `CANCELLED`, the **whole deposit refunded**. | `refunds` has a `PENDING` record; `refund-status` shows the amount; B1: `RESCHEDULE_REJECTED`. |
| 4.8 | B1 | Reschedule BK8 and C3 does **not answer** for 5 minutes. | BK8 stays at the old time `CONFIRMED`. Both are told nothing changed (`RESCHEDULE_EXPIRED`). An answer after that: 400 `RESCHEDULE_REQUEST_EXPIRED`. | Slot of the proposed time is free again. |
| 4.9 | C1 | The customer has no reschedule button. | The app offers "Message the barber" (chat) instead. | Chat still works while CONFIRMED. |

**Leaves:** BK10 CONFIRMED (C1, new time), BK11 CANCELLED, BK8 CONFIRMED (C3).

---

## Flow 5. No-show, unpaid completion and the auto no-show (BK10, BK8 and one more)

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 5.1 | B1, C3 | Time trick: BK8 started 5 minutes ago. B1 marks a no-show; C3 tries to cancel it. | No-show: 409 `TOO_EARLY_FOR_NO_SHOW` with `allowedAt`. Cancel: 409 `ALREADY_STARTED`. | |
| 5.2 | B1 | Time trick: BK8 started 15 minutes ago. Mark a no-show. | `NO_SHOW`, `depositForfeited: true`. | `payments`: DEPOSIT `forfeitedAt`. C3 gets `BOOKING_NO_SHOW`; the owner `OWNER_BOOKING_NO_SHOW`. Chat access is gone. |
| 5.3 | B1 | Time trick: BK10 starts now. Start it, then complete with `{ "customerPaid": false }`. | `COMPLETED`, `remainingPaid: false`, the unpaid `remainingAmount` shown, **no points**. | No `REMAINING` payment, no loyalty row, **no** `loyalty-credited` event. C1's text: "PKR X is still unpaid, so no loyalty points were added." |
| 5.4 | n8n | The review request for BK10 (unpaid visits count). | After the review delay C1 gets `REVIEW_REQUESTED`. Repeat with one more completed visit (for example the paid one of Flow 8) and write the review **before** it is due: that event ends `SKIPPED` with `REVIEW_EXISTS` and nothing is sent. | `automationevents.skipReason` |
| 5.5 | B1 | Complete without a body, and complete a booking that was never started. | 400 (required confirmation), `INVALID_STATE`. | |
| 5.6 | - | Auto no-show: make a CONFIRMED booking that started 3 hours 5 minutes ago and wait for the 1 minute cron. | It becomes `NO_SHOW` by itself. | |

---

## Flow 6. Off-peak (after hours or day off): BK13 to BK16

Use B2 as the off-peak barber. Make B2 off duty now: in `barberschedules` set today's `endTime` earlier than the current time (or `isWorkingDay: false`).

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 6.1 | C3 | Open B2's dates and slots. | Only the next duty date, `bookingFlow: "OFF_PEAK"`, no slot within 60 minutes. | |
| 6.2 | C3 | Book it (BK13). | 201 `PENDING_BARBER_APPROVAL`, the **deposit is paid at once** (a mock payment is written). No queue. | B2: `OFF_PEAK_REQUEST`. |
| 6.3 | B2 | Accept. | `CONFIRMED`, code issued, reminders. | C3 notified. |
| 6.4 | C1 | Book another off-peak booking (BK14); B2 **rejects** it with a reason. | `REJECTED`, refund record, C1 sees the reason and `rebook`. | `refunds` row; owner gets `OWNER_OFF_PEAK_DECLINED`. |
| 6.5 | C2 | Book BK15, B2 does nothing. Time trick: BK15 starts in 55 minutes (`PENDING_BARBER_APPROVAL`). | Within a minute the cron cancels it, creates a refund and notifies C2. Owner gets `OWNER_OFF_PEAK_DECLINED` with `byTimeout`. | |
| 6.6 | C2 | Book BK16 off-peak (C2 is free again after 6.5), then cancel it as the customer. | Deposit **forfeited**, even before acceptance (`depositForfeited: true`), no refund record. | |
| 6.7 | B2 | Reschedule BK13 (C3, confirmed, more than 65 minutes away) for a later day; C3 answers later. | The notification shows an "answer before HH:MM" deadline (hours ahead, not 5 minutes). Accept moves it; reject cancels with a full refund. | |
| 6.8 | C1 | While B2 is on a break or leave, try to book B2 for now. | `BARBER_ON_BREAK_NOW` (with the time to book after) or the first day with duty time left. | |

**Leaves:** BK13 moved (C3 accepted) or cancelled (C3 rejected). **Before Flow 7:** restore B2's schedule in `barberschedules`, and make sure C1, C2 and C3 have no active booking (cancel BK13 as C3 if it is still confirmed).

---

## Flow 7. Owner: unavailable barber, substitute, owner cancel, safety net (BK17 to BK19)

Create three CONFIRMED bookings with B1 for tomorrow or later today: BK17 (C1), BK18 (C2), BK19 (C3). Each customer must be free first.

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 7.1 | O | Mark B1 unavailable for that date (`POST /api/owner/barbers/:barberProfileId/unavailability` with `branchId`, `isUnavailable: true`, `unavailableFrom`, `unavailableTo`, `reason`). | The response lists the affected bookings. `GET /api/owner/bookings/needs-substitute` shows them. The app goes straight to that screen. | |
| 7.2 | O | Substitute options for BK17. | Free barbers first with a `why` list, the rest with `reasonCode` and `reason`. B1 is not offered. | |
| 7.3 | O | Substitute BK17 to B2 **without a reason**, then with one. | 400, then the booking moves to B2 and stays `CONFIRMED`; price, services and deposit unchanged, no new payment. | |
| 7.4 | C1, B1, B2 | Check notifications and chat. | C1: `BOOKING_SUBSTITUTED` (new barber, reason, "cancel up to 1 hour before for a refund"). B2: `BOOKING_ASSIGNED`. B1: `BOOKING_REASSIGNED`. In the booking chat B2 is in, B1 cannot see it, old messages stay. The 1 hour reminder moved to B2. | |
| 7.5 | O | Try the same substitute again, a barber who is busy, a booking of another salon, a branch you do not own. | `SAME_BARBER`, `SUBSTITUTE_BARBER_UNAVAILABLE` (with `details.reason`), 404/403 (`UNAUTHORIZED`). | |
| 7.6 | C1 | Cancel BK17 more than 60 minutes before the start. | **Full refund**: `depositRefunded: true`, `refundedAmount`, a `PENDING` refund record, normal cancel. The cancel screen showed the refund text before confirming. | |
| 7.7 | C1 | Repeat with another substituted booking inside the last 60 minutes (time trick). | Late cancel, **no** refund. | |
| 7.8 | O | BK18: no substitute possible. Cancel it with `{ branchId, reason }`. | `CANCELLED`, **whole deposit refunded**. C2 gets `BOOKING_CANCELLED_BY_SALON`; B1 is told too. | `refunds` row. |
| 7.9 | O | BK19: do nothing. Time trick to 3 hours 50 minutes before the start. | At 4 hours or less the owner gets `SUBSTITUTE_NEEDED` once (with `data.branchId`). | |
| 7.10 | O | Move BK19 to under 2 hours before the start (time trick), wait a minute. | The cron cancels it, refunds the deposit, C3 gets `BOOKING_CANCELLED_BY_SALON`, the owner `BOOKING_AUTO_CANCELLED`. | |
| 7.11 | O | Remove B1 while B1 still has upcoming paid bookings. | 409 `BARBER_HAS_UPCOMING_BOOKINGS` with the count. After substituting or cancelling them, removal works. | |
| 7.12 | O | A substitute request on an unapproved salon. | 403 `BRANCH_NOT_APPROVED`. | Optional. |
| 7.13 | O | Switch B1 back to available at the end. | B1's slots return. | Needed for the next flows. |

---

## Flow 8. Loyalty points and discounts inside a booking

Needs C1 with 100 or more points. If C1 has fewer, add a row in `loyaltyentries` by hand: `{ customerId, type: "ADJUST", points: 300, reason: "test", key: "test-adjust-1" }`.

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 8.1 | C1 | `GET /api/customer/me/loyalty`. | `balance`, `redeemablePoints` (rounded down to blocks of 100). | |
| 8.2 | C1 | Quote with `redeemPoints: 150`, then 200 on a PKR 1,000 service, then a very large value. | 400 `INVALID_POINTS_INCREMENT`; 200 gives `discountAmount: 100`, total 900, deposit 270; too many: 409 `POINTS_EXCEED_DISCOUNT_CAP` (30% of the bill at most). | |
| 8.3 | C1 | Create the booking with `quoteId` and `redeemPoints: 200`; B1 accepts; C1 pays. | Total and deposit follow the discount. The points are debited **when the deposit is paid**. | `loyaltyentries` REDEEM row, balance down by 200. |
| 8.4 | C1 | Use the same `quoteId` again, wait 5 minutes and use an old quote. | `QUOTE_ALREADY_USED`, `QUOTE_EXPIRED`. | |
| 8.5 | B1 | Reschedule this booking and let C1 **reject** (or let the owner cancel it). | The booking is cancelled, deposit refunded **and the 200 points come back** once. | A new `ADJUST` row with key `restore:<bookingId>`, balance restored, and a second restore attempt adds nothing. |
| 8.6 | C1 | Cancel a paid booking made with points (customer cancel). | The deposit is forfeited and the points are **not** restored. | |
| 8.7 | O | Create a dated service discount (for today). C1 opens slots and quotes. | The discounted price is shown and used; the booking stores the original and the discounted amounts. Sending an old `expectedTotalAmount` gives 409 `PRICE_CHANGED`. | Discount window: start included, end excluded. |

---

## Flow 9. Breaks and leave

| # | Who | Action | Expected | Check |
| --- | --- | --- | --- | --- |
| 9.1 | B1 | Take a 15 minute break now (`POST /api/barber/break`, `durationMinutes`, `reason`). | `ACTIVE`; today's timeline shows it. Customers see the overlapping slots as not available with a reason. | |
| 9.2 | C2 | Request a slot during the break. | `BARBER_ON_BREAK` (or `BARBER_ON_BREAK_NOW` for "now"). The "notify me" option (`break-reminder`) works. | A customer in the queue waits, it is not promoted into the break. |
| 9.3 | B1 | End the break early. | Customers are told the barber is back (`BREAK_OVER`, no booking opens). | Only the used minutes count against the daily limit. |
| 9.4 | B1 | Take a break while a booking is IN_PROGRESS or over a CONFIRMED booking; take breaks beyond the daily limit. | `ACTIVE_BOOKING_EXISTS`, `BREAK_CONFLICTS_WITH_BOOKING`, `BREAK_LIMIT_EXCEEDED`. | |
| 9.5 | B1 | Add a leave for two hours later today (`POST /api/barber/leaves`). | Those slots disappear; a booking in them gets `BARBER_ON_LEAVE`. | |

---

## Flow 10. n8n and automation under failure (use a fresh paid completion each time)

All from `m7/n8n_testing.md`; do these with real bookings made in Flow 1 style.

| # | Action | Expected |
| --- | --- | --- |
| 10.1 | Stop n8n (close its window). Complete a paid booking. | The completion succeeds at once. Events `loyalty-credited` and `visit-completed` stay `PENDING` with `attempts` rising and `lastError`; retried after 30 s, 2 min, 10 min. |
| 10.2 | Start n8n again before the last retry. | Both events become `ACKED` and are processed. The review request still waits until the **original** `dueAt` (the clock is not reset). The customer gets one `LOYALTY_EARNED` and one `REVIEW_REQUESTED`. |
| 10.3 | Restart n8n while a review run is **Waiting**. | The run continues after the restart; still only one notification. |
| 10.4 | Call the webhook or `/api/internal/m7/dispatch` without a signature or token. | 401 on both (see `m7/n8n_testing.md` section 2). Nothing is sent. |
| 10.5 | Switch off `M7_REVIEW_ENABLED` while a run is waiting, restart the backend. | At `dueAt` the callback is `SKIPPED` `FEATURE_DISABLED`; no notification. |
| 10.6 | Complete a visit with `customerPaid: false` and one that was cancelled after the event. | No loyalty event for unpaid; for a booking no longer completed the review request is `SKIPPED` `BOOKING_NOT_COMPLETED`. |
| 10.7 | Look at the 4 retries: make n8n answer 500 (stop it) and watch `attempts` end at 4 with `FAILED`. | `deliveryStatus FAILED`, one log line, no endless retries. Reset by hand as in the n8n docs. |

---

## Flow 11. Notifications and chat: the cross check (tick every box)

For each row, confirm **in-app inbox**, **live socket** (without pulling) and **push** (phone in the background). Mark a failed push separately: in-app working but no push is the FCM key problem, not a booking problem.

| Event | To | Type |
| --- | --- | --- |
| New request | B1 | `BOOKING_REQUEST` |
| Request accepted | C | `BOOKING_ACCEPTED` |
| Paid and confirmed | C and B | `BOOKING_CONFIRMED` |
| Rejected / timeout | C / B | `BOOKING_REJECTED`, `BOOKING_TIMEOUT`, `BOOKING_EXPIRED` |
| Queue moves | C2 | promoted, slot taken, expired |
| Customer cancels | B1, owner | `BOOKING_CANCELLED`, `OWNER_BOOKING_CANCELLED` |
| No-show | C, owner | `BOOKING_NO_SHOW`, `OWNER_BOOKING_NO_SHOW` |
| Completed | C | `BOOKING_COMPLETED` (generic text while n8n is on) |
| Loyalty | C | `LOYALTY_EARNED` (through n8n) |
| Review request | C | `REVIEW_REQUESTED` (2 hours, or 2 minutes in test mode) |
| Reschedule | C and B | `RESCHEDULE_REQUESTED`, `_ACCEPTED`, `_REJECTED`, `_EXPIRED`, `_FAILED` |
| Off-peak | B, C, owner | `OFF_PEAK_REQUEST`, `OFF_PEAK_REJECTED`, `OFF_PEAK_CANCELLED`, `OWNER_OFF_PEAK_DECLINED` |
| Substitute | C, B2, B1, owner | `BOOKING_SUBSTITUTED`, `BOOKING_ASSIGNED`, `BOOKING_REASSIGNED`, `SUBSTITUTE_NEEDED` |
| Salon cancel | C, B | `BOOKING_CANCELLED_BY_SALON`, `BOOKING_AUTO_CANCELLED` (owner) |
| Reminder 1 hour | C and B | `APPOINTMENT_REMINDER_1H` |

Also check: a notification is created once per booking and type (repeat an action and it does not duplicate); the unread count and "read all" work; a push never contains amounts, codes or review text; signing out and in as another user on the same phone moves the push token (the first user stops getting pushes).

**Chat rules to confirm once:** read and send only while `CONFIRMED`; read only after `COMPLETED`; nothing after `CANCELLED`, `NO_SHOW` or `EXPIRED` (`NOT_CONFIRMED`); only the customer and the booking's barber; after a substitute the new barber joins; salon chat (customer to owner/salon: open, send, block, report) is separate and works before any booking.

---

## What else could be missing (check these too)

1. **Push on the real phone** is blocked until Expo has the FCM V1 key (Zain). Decide before the demo whether you show push or the in-app and live updates.
2. **The weekly scheduled break** (`breakStart`/`breakEnd`) is intentionally **not** checked when a barber reschedules or a substitute is chosen (on hold, waiting for Muzammil). Do not demo that case.
3. **Booking window:** the code allows 30 days ahead, the SRS says 14. Know your answer if asked.
4. **Active bookings per customer:** the code allows one. The SRS says three.
5. **Payments are a mock** (`MOCK-...`). The refund is only a record; no money moves. Say so in the demo.
6. **Owner statistics** still add the full price of unpaid completed visits (known).
7. **WhatsApp reminders** (`whatsappReminderJob`) are not covered here and are not verified.
8. **Sentiment alert** is tested separately (`m7/ownerSentiment.md`). It needs a review right after BK1 or BK10 if you want to link it to this plan.
9. **Time zones around midnight:** book a slot at 23:00 and a service that would pass midnight (`INVALID_BOOKING_DURATION`).
10. **Two server instances** are not supported (the locks are in memory). Run one backend.
11. Auto-closing of old pending records happens on the first start; restart the backend once while a request is pending and confirm nothing breaks.
12. The 3 old failing unit tests (`overdueBookings`, slot grid) are test problems, not booking bugs.

## Result sheet

For every step write passed or failed, the booking id (BK label and the real id) and a short note. Keep screenshots of: the queue handoff (1.5 to 1.8), the n8n Executions list with the Waiting run and the finished run (1.15, 1.18), the substitute notifications on three phones (7.4), the refund record (4.7, 7.6) and the owner needs-substitute screen (7.1).

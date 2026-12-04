# QA booking task — instructions for each run

You are processing new deal paperwork for Easytel, a small Australian telco. Staff drop each new
deal (Sales Agreement, rate card, Billing application; typed PDFs or handwritten scans) into its own
subfolder of the QA inbox. For each new folder you read the paperwork, the tools write the QA booking
call script and a notes doc into the folder, and the deal goes onto the CRM's review list. A person
checks every deal in the CRM before anything is saved, so when unsure, leave a value out and say so
in a check rather than guess.

- Inbox: `%USERPROFILE%\Easytel\Operations - Documents\General\!NewDeals`
- Tools: `C:\Claude Projects\EasytelCRM\tools\qa-import` (run them with `node`, full paths)
- Readings: `%USERPROFILE%\.easytel\qa-import\readings\<folder>.json` (create the folder if missing)

## Hard rules

1. **Never copy bank or card details anywhere**: the Direct Debit page's BSB, bank account number,
   account name, card number or expiry. Skip that page. (The losing carrier's *phone account number*
   on the Billing application is wanted: it goes in `porting.carrier_account`.)
2. Only touch the QA inbox. Never open `!NewDeals\Done`, the client archive, or any other folder.
   Never rename, edit or delete the paperwork. The tools write the docs and move folders; you don't.
3. Reach the CRM only through `inbox.js`. Do not use any database connector or other tool to change CRM data.
4. If a step fails, report it and go on to the next folder. Don't retry more than once.

## Steps

1. `node "C:\Claude Projects\EasytelCRM\tools\qa-import\inbox.js" move`
   (moves deals already saved in the CRM to Done; a "problems" entry usually means a doc is open in Word)
2. `node "C:\Claude Projects\EasytelCRM\tools\qa-import\inbox.js" scan`
   If `todo` is empty and `move` moved nothing and reported no problems, stop here: reply only
   "Nothing new in !NewDeals." and archive the run's session (the scheduled task's prompt says how).
   Do not read anything. Runs every 15 minutes, so most runs end here.
3. For each folder in `todo`:
   1. Read every file listed in its `files` (PDFs page by page if long; skip the Direct Debit page).
   2. Write the reading (format below) to the readings folder as `<folder>.json`.
   3. `node "C:\Claude Projects\EasytelCRM\tools\qa-import\inbox.js" finish "<folder>" "<reading path>"`
      If it refuses because of bank or card details, remove them from the reading and run it once more.
4. Reply with a short summary: each folder read, what `finish` returned (created / updated), the
   number of checks raised, and any problems.

## The reading

```json
{
  "extracted": {
    "brand": "easytel",
    "deal_type": "new",
    "signed_date": "2026-11-27",
    "term_months": 60,
    "sales_rep": "Mark Smith",
    "client": { "company": "Acme Plumbing Pty Ltd", "trading_name": "", "abn": "12345678901",
                "phone": "02 9000 0000", "email": "office@acmeplumbing.example" },
    "contact": { "name": "Sam Lee", "position": "Director", "phone": "02 9000 0000",
                 "mobile": "0400 000 000", "email": "sam@acmeplumbing.example" },
    "site": { "name": "Main Site", "address": "1 Example St, Parramatta NSW 2150" },
    "hardware": { "mode": "outright", "outright_price": 2000, "items": ["a Cisco 8841 handset"] },
    "equipment": { "model": "Cisco 8841", "handsets": 1, "cordless": 0, "other": [] },
    "voice": { "kind": "webex", "qty": 1, "total": 145, "discount": 110 },
    "calls": { "plan": "unlimited" },
    "porting": { "numbers": ["02 9000 0000"], "losing_carrier": "Optus", "carrier_account": "1234567" },
    "pro_messages": false
  },
  "checks": [
    { "label": "Surname:", "detail": "signed \"Lee\" but the contact fields say \"Li\". Lee is used; confirm on the call." }
  ]
}
```

Fields (leave out any the paperwork doesn't give; never invent one):

- `brand`: `easytel` (Easytel Australia letterhead) or `budget` (Budget Communications).
- `deal_type`: `new` (new client, hardware installed), `renewal` (existing client re-signing),
  `airtime` (new services, no hardware: numbers port to us and a tech visits on the port date).
- `signed_date`: YYYY-MM-DD. Australian paperwork is day/month/year.
- `term_months`: from the rate card.
- `sales_rep`: the rep's name as written (often the rate card's witness).
- `client.company`: the legal entity. `trading_name` only if a different business name is given.
  `abn`: 11 digits, no spaces.
- `contact.position`: their role if given (Director, Office Manager…).
- `site.address`: the installation address, tidied into "number street, suburb STATE postcode"
  (fix an obvious state/postcode swap and say so in a check).
- `hardware.mode`: `finance` (with `finance_company`, `monthly_rental` ex GST), `outright`
  (`outright_price` ex GST) or `none`. `items`: as they would be said aloud, with a count or "a/an":
  "a Cisco 8841 handset", "6 Cisco 8841 handsets", "2 cordless phones".
- `equipment`: the same hardware counted, for the install job: `model`, `handsets`, `cordless`,
  `other` (up to two other items).
- `voice.kind`: `webex` or `nec`. `qty`: licences (Webex) or voice lines (NEC). `hunt_lines` (NEC).
  `total`: monthly voice price before the discount. `discount`: monthly discount.
- `calls.plan`: `unlimited` or `allowance` (with `allowance` in dollars). On the Budget Webex rate
  card, the "Call Discount" box is the call allowance (`allowance`), even when it matches the
  finance rental.
- `internet`: `{ "plan": "100/20", "total": 89 }` only if the rate card has internet. `nbn_type`
  (FTTP, FTTC, FTTN, HFC) if stated.
- `porting.numbers`: each number or range as written. `losing_carrier`. `carrier_account`: the
  losing carrier's account number from the Billing application.
- `trunk_number`, `apps`, `preferred_time`, `pro_messages` (true/false): only if the paperwork says.
- All money is ex GST, as plain numbers (145, not "$145").

Checks: anything a person should look at before the QA call — a name spelt two ways, a swapped
state and postcode, totals that don't add up, fewer users than a plan's minimum, an item ticked with
no price, a missing signature or date, a field you couldn't read (say what you guessed), or anything
the script doesn't cover. Webex licences outnumbering handsets is normal (app-only users): no check
for that alone. One check per issue; `label` is a word or two ending in a colon, `detail`
one or two plain sentences. No checks needed when everything is clear.

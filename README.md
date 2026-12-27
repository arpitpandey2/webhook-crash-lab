# Webhook Crash Lab

Finds the exact moment a crash makes a payment webhook lose money.

![Report showing that a crash loses a payment of 499](report.png)

*A crash just before the wallet update: the balance should be 1499, but payment_1 is lost and it ends at 1000.*

<details>
<summary>See the rest of the report</summary>

![Results for payment_2](report-2.png)
![Results for refund_1](report-3.png)

</details>

## The problem

Payment companies send webhooks more than once, and servers can crash halfway
through one. If the app marks a payment as "done" and crashes before adding the
money, the retry is skipped and the money is lost.

## What it does

It runs a small proxy between a Node.js app and MongoDB, then:

1. Sends the events normally and remembers the correct data
2. Repeats them with a duplicate, a race, or a real crash before each write
3. Restarts the app, retries the event, and compares the data

```
FAIL  crash  crash during payment_1, just before "update wallets"
        wallets: expected {"_id":"arpit","balance":1499}
                 got      {"_id":"arpit","balance":1000}
```

## Demo results

| Handler | Duplicate | Race | Crash |
|---|---|---|---|
| naive | fails | fails | fails |
| check-first | passes | fails | fails |
| claim-first | passes | passes | fails |
| safe | passes | passes | passes |

## Run it

You need Node.js 22.24 or newer and MongoDB on port 27017.

```
npm install
npm run demo
node src/main.js safe
npm test
```

`npm run demo` tests the `claim-first` handler, so failures there are expected.
Each run saves `report.html` and empties the `crashlab_test` database.

## How it is built

- `src/wire.js` reads MongoDB's network messages
- `src/proxy.js` counts, blocks and holds writes
- `src/app-process.js` starts, kills and restarts the app
- `src/tester.js` runs every case and compares the data
- `demo/` is a small Express payment app with four handlers

## Limits

- Tested only on the demo app so far
- MongoDB only, without encryption or transactions
- Ignores dates and generated ids when comparing data
- Does not test events arriving in a different order
- Does not see emails or calls to other services

## License

MIT
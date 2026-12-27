// Four ways to handle the same payment message. Only the last one is safe.
export const handlers = {
  // Adds the money every time, even for a repeated message.
  async naive(db, event) {
    await db.collection('wallets').updateOne({ _id: event.user }, { $inc: { balance: event.amount } });
    await db.collection('history').insertOne({ event: event.id, amount: event.amount, at: new Date() });
  },

  // Looks first. Two copies at the same moment both see "not done yet".
  async 'check-first'(db, event) {
    if (await db.collection('done').findOne({ _id: event.id })) return;
    await db.collection('wallets').updateOne({ _id: event.user }, { $inc: { balance: event.amount } });
    await db.collection('history').insertOne({ event: event.id, amount: event.amount, at: new Date() });
    await db.collection('done').insertOne({ _id: event.id });
  },

  // Marks it done first. A crash right after that loses the money.
  async 'claim-first'(db, event) {
    try {
      await db.collection('done').insertOne({ _id: event.id });
    } catch (error) {
      if (error.code === 11000) return; // already there
      throw error;
    }
    await db.collection('wallets').updateOne({ _id: event.user }, { $inc: { balance: event.amount } });
    await db.collection('history').insertOne({ event: event.id, amount: event.amount, at: new Date() });
  },

  // Every write can be repeated without harm, so a retry always finishes the job.
  async safe(db, event) {
    await db.collection('wallets').updateOne(
      { _id: event.user, applied: { $ne: event.id } },
      { $inc: { balance: event.amount }, $push: { applied: event.id } },
    );
    await db.collection('history').updateOne(
      { _id: event.id },
      { $setOnInsert: { amount: event.amount, at: new Date() } },
      { upsert: true },
    );
  },
};
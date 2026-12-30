// A single pooled client is reused by all requests in a warm Vercel instance.
export async function openMongoStore(uri, databaseName) {
  const {MongoClient} = await import('mongodb');
  const client = new MongoClient(uri, {
    maxPoolSize:5,
    minPoolSize:0,
    serverSelectionTimeoutMS:10000,
    waitQueueTimeoutMS:10000
  });
  try {
    await client.connect();
    const database = client.db(databaseName);
    const users = database.collection('users');
    const sessions = database.collection('sessions');
    const diary = database.collection('diary');
    const preferences = database.collection('preferences');
    const attempts = database.collection('login_attempts');
    const activity = database.collection('activity');
    await Promise.all([
      users.createIndex({email:1},{unique:true}),
      diary.createIndex({user_id:1,date:1},{unique:true}),
      sessions.createIndex({user_id:1}),
      sessions.createIndex({expiresAt:1},{expireAfterSeconds:0}),
      attempts.createIndex({expiresAt:1},{expireAfterSeconds:0}),
      activity.createIndex({user_id:1,day:1},{unique:true})
    ]);

    async function mutateDiary(userId, operation) {
      return client.withSession(session => session.withTransaction(async () => {
        // Touching the parent account serializes diary writes with account deletion.
        // A concurrent deletion cannot leave diary rows behind or recreate the account.
        const locked = await users.updateOne({_id:userId},{$inc:{revision:1}},{session});
        if (!locked.matchedCount) throw Error('Account is no longer available.');
        return operation(session);
      },{writeConcern:{w:'majority'}}));
    }

    const importEntries = (userId, entries) => mutateDiary(userId, async session => {
      if (!entries.length) return;
      await diary.bulkWrite(entries.map(entry=>({updateOne:{
        filter:{user_id:userId,date:entry.date},
        update:{$set:{entry}},upsert:true
      }})),{session,ordered:true});
    });
    return {
      findUser:async email => {
        const value = await users.findOne({email});
        return value ? {...value,id:value._id} : null;
      },
      createUser:async user => users.insertOne({_id:user.id,email:user.email,salt:user.salt,hash:user.hash,revision:0,createdAt:new Date()}),
      recordActivity:async (userId,kind,day) => activity.updateOne({user_id:userId,day},{$inc:{[kind]:1}},{upsert:true}),
      founderStats:async since => {
        const [signups,active,totals]=await Promise.all([
          users.countDocuments({createdAt:{$gte:new Date(since)}}),
          activity.distinct('user_id',{day:{$gte:since}}),
          activity.aggregate([{$match:{day:{$gte:since}}},{$group:{_id:null,opens:{$sum:'$opens'},logins:{$sum:'$logins'},entries:{$sum:'$entries'},reports:{$sum:'$reports'}}}]).next()
        ]);
        return {signups,activeUsers:active.length,...(totals||{opens:0,logins:0,entries:0,reports:0})};
      },
      findSession:async (tokenHash,now) => {
        // TTL cleanup is asynchronous, so expiry is checked in the query as well.
        const session = await sessions.findOne({_id:tokenHash,expiresAt:{$gt:new Date(now)}});
        if (!session) return null;
        const user = await users.findOne({_id:session.user_id},{projection:{email:1}});
        return user ? {id:user._id,email:user.email} : null;
      },
      saveSession:async (tokenHash,userId,expiry) => mutateDiary(userId,session=>sessions.insertOne({_id:tokenHash,user_id:userId,expiresAt:new Date(expiry)},{session})),
      revokeSession:async tokenHash => sessions.deleteOne({_id:tokenHash}),
      incrementAttempts:async (key,window) => {
        const result = await attempts.findOneAndUpdate(
          {_id:key+':'+window},
          {$inc:{count:1},$setOnInsert:{expiresAt:new Date((window+2)*60000)}},
          {upsert:true,returnDocument:'after'}
        );
        return result.count;
      },
      listEntries:async userId => (await diary.find({user_id:userId},{projection:{entry:1}}).sort({date:1}).toArray()).map(row=>row.entry),
      saveEntry:async (userId,entry) => importEntries(userId,[entry]),
      importEntries,
      deleteEntry:async (userId,date) => mutateDiary(userId, session=>diary.deleteOne({user_id:userId,date},{session})),
      clearEntries:async userId => mutateDiary(userId, session=>diary.deleteMany({user_id:userId},{session})),
      getSettings:async userId => (await preferences.findOne({_id:userId}))?.value || {},
      saveSettings:async (userId,value) => mutateDiary(userId, session=>preferences.updateOne({_id:userId},{$set:{value}},{upsert:true,session})),
      deleteAccount:async userId => mutateDiary(userId,async session => {
        // Keep transaction operations sequential, as required by MongoDB's driver.
        await diary.deleteMany({user_id:userId},{session});
        await activity.deleteMany({user_id:userId},{session});
        await preferences.deleteOne({_id:userId},{session});
        await sessions.deleteMany({user_id:userId},{session});
        await users.deleteOne({_id:userId},{session});
      }),
      close:async () => client.close()
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}

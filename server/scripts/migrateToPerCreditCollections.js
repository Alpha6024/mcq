import {
  connectToDatabase,
  closeDatabase,
  getCreditsMetaCollection,
} from '../db/mongo.js';

const LEGACY_CREDIT_MAPPING = [
  {
    creditId: 1,
    collectionName: 'credit_1',
    displayName: 'Credit 1',
    category: 'General',
    description: 'Question bank migrated from Credit 1.',
  },
  {
    creditId: 2,
    collectionName: 'credit_2',
    displayName: 'Credit 2',
    category: 'General',
    description: 'Question bank migrated from Credit 2.',
  },
  {
    creditId: 3,
    collectionName: 'credit_3',
    displayName: 'Credit 3',
    category: 'General',
    description: 'Question bank migrated from Credit 3.',
  },
  {
    creditId: 4,
    collectionName: 'credit_4',
    displayName: 'Credit 4',
    category: 'General',
    description: 'Question bank migrated from Credit 4.',
  },
];

/**
 * Safely migrate existing questions from `mcq.questions` into `credit_1`..`credit_4`
 * and initialize `mcq.credits` metadata without deleting `questions` or `test_history`.
 */
export async function runMigration() {
  const db = await connectToDatabase();
  const legacyCol = db.collection('questions');
  const backupCol = db.collection('questions_backup');
  const creditsCol = await getCreditsMetaCollection();

  const totalLegacy = await legacyCol.countDocuments({});
  console.log(`Found ${totalLegacy} documents in legacy "questions" collection.`);

  if (totalLegacy === 0) {
    throw new Error('Legacy "questions" collection is empty; aborting migration.');
  }

  // 1. Ensure backup copy exists in questions_backup before migrating
  const existingBackupCount = await backupCol.countDocuments({});
  if (existingBackupCount < totalLegacy) {
    const allLegacyDocs = await legacyCol.find({}).toArray();
    for (const doc of allLegacyDocs) {
      await backupCol.replaceOne({ _id: doc._id }, doc, { upsert: true });
    }
    const verifiedBackupCount = await backupCol.countDocuments({});
    console.log(`Backup verified in "questions_backup": ${verifiedBackupCount} documents.`);
  } else {
    console.log(`Backup already present in "questions_backup": ${existingBackupCount} documents.`);
  }

  // 2. Migrate each creditId (1..4) into its own collection
  const results = [];
  const now = new Date().toISOString();

  for (const cfg of LEGACY_CREDIT_MAPPING) {
    const targetCol = db.collection(cfg.collectionName);
    const docs = await legacyCol
      .find({ creditId: cfg.creditId })
      .sort({ questionNumber: 1, _id: 1 })
      .toArray();

    for (const doc of docs) {
      const migratedDoc = {
        ...doc,
        collectionName: cfg.collectionName,
      };
      await targetCol.replaceOne({ _id: doc._id }, migratedDoc, { upsert: true });
    }

    const migratedCount = await targetCol.countDocuments({});
    const existingMeta = await creditsCol.findOne({ collectionName: cfg.collectionName });

    await creditsCol.updateOne(
      { collectionName: cfg.collectionName },
      {
        $set: {
          collectionName: cfg.collectionName,
          displayName: existingMeta?.displayName || cfg.displayName,
          category: existingMeta?.category || cfg.category,
          description: existingMeta?.description || cfg.description,
          questionCount: migratedCount,
          legacyCreditId: cfg.creditId,
          lastImportedAt: existingMeta?.lastImportedAt || now,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true }
    );

    results.push({
      creditId: cfg.creditId,
      collectionName: cfg.collectionName,
      sourceCount: docs.length,
      migratedCount,
    });
  }

  const historyCount = await db.collection('test_history').countDocuments({});
  console.log('Migration summary:', JSON.stringify(results));
  console.log(`Original "questions" collection preserved (${totalLegacy} docs).`);
  console.log(`Existing "test_history" collection preserved (${historyCount} docs).`);

  return {
    totalLegacy,
    historyCount,
    results,
  };
}

// Run directly if invoked via CLI
if (process.argv[1] && process.argv[1].endsWith('migrateToPerCreditCollections.js')) {
  runMigration()
    .then(() => closeDatabase())
    .catch(async (err) => {
      console.error('Migration error:', err?.message || err);
      await closeDatabase();
      process.exit(1);
    });
}

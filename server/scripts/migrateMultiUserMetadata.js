import crypto from 'node:crypto';
import {
  connectToDatabase,
  closeDatabase,
  getCreditsMetaCollection,
  getCreditQuestionsCollection,
  isValidCollectionName,
} from '../db/mongo.js';

/**
 * Idempotently backfill multi-user ownership and visibility metadata onto existing
 * question bank metadata documents in `mcq.credits` without modifying questions or test_history.
 */
export async function migrateLegacyCreditsMetadata(creditsCol, getCollection) {
  const allCredits = await creditsCol.find({}).toArray();
  let updatedCount = 0;
  const now = new Date().toISOString();

  for (const meta of allCredits) {
    const patch = {};
    if (!meta.bankId) {
      patch.bankId = crypto.randomUUID ? crypto.randomUUID() : `bank_${meta.collectionName}`;
    }
    if (!meta.ownerUserId) {
      patch.ownerUserId = 'system_admin';
    }
    if (!meta.ownerUsername) {
      patch.ownerUsername = 'Platform Admin';
    }
    if (!meta.visibility) {
      patch.visibility = 'PUBLIC';
    }
    if (!meta.importMethod) {
      patch.importMethod = meta.legacyCreditId ? 'legacy' : 'manual';
    }
    if (getCollection && isValidCollectionName(meta.collectionName)) {
      const col = await getCollection(meta.collectionName);
      const count = await col.countDocuments({});
      if (meta.questionCount !== count) {
        patch.questionCount = count;
      }
    }

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = meta.updatedAt || now;
      await creditsCol.updateOne({ _id: meta._id }, { $set: patch });
      updatedCount += 1;
    }
  }

  return {
    totalCredits: allCredits.length,
    updatedCount,
  };
}

const isDirectExecution =
  process.argv[1] && process.argv[1].endsWith('migrateMultiUserMetadata.js');

if (isDirectExecution) {
  connectToDatabase()
    .then(async () => {
      const creditsCol = await getCreditsMetaCollection();
      const result = await migrateLegacyCreditsMetadata(
        creditsCol,
        getCreditQuestionsCollection
      );
      console.log('Multi-user metadata migration complete:', result);
      await closeDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err?.message || err);
      await closeDatabase();
      process.exit(1);
    });
}

/**
 * Deletes the throwaway accounts created by scripts/smoke-test.sh (smoke-*@example.com),
 * so running the smoke test against a real database leaves nothing behind.
 *
 * Only users who are no longer in any group are removed, so this can never orphan an
 * expense or settlement. Usage (from server/): npm run smoke:cleanup
 */
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Group } from '../src/models/Group.js';

const SMOKE_EMAIL = /^smoke-[abc]-\d+@example\.com$/;

await mongoose.connect(env.MONGODB_URI, {
  serverSelectionTimeoutMS: 10_000,
  ...(env.MONGODB_DB_NAME && { dbName: env.MONGODB_DB_NAME }),
});
try {
  const smokeUsers = await User.find({ email: SMOKE_EMAIL }).select('_id email').lean();
  const stillInGroups = await Group.distinct('members.user', {
    'members.user': { $in: smokeUsers.map((u) => u._id) },
  });
  const keep = new Set(stillInGroups.map(String));
  const removable = smokeUsers.filter((u) => !keep.has(String(u._id)));

  const { deletedCount } = await User.deleteMany({ _id: { $in: removable.map((u) => u._id) } });
  console.log(
    `Smoke users found: ${smokeUsers.length}, deleted: ${deletedCount}, kept (still in a group): ${keep.size}`,
  );
} finally {
  await mongoose.disconnect();
}

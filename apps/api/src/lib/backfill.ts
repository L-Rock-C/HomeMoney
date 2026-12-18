import { prisma } from './prisma.js';
import {
  seedDefaultAccounts,
  seedDefaultCategories,
  seedDefaultPaymentMethods,
} from './default-seed.js';

export async function ensureUserData() {
  const lucas = await prisma.user.findFirst({
    where: { name: 'Lucas' },
    select: { id: true },
  });

  if (lucas) {
    // Backfill any legacy unowned records to the primary user
    await Promise.all([
      prisma.account.updateMany({ where: { userId: null }, data: { userId: lucas.id } }),
      prisma.category.updateMany({ where: { userId: null }, data: { userId: lucas.id } }),
      prisma.paymentMethod.updateMany({ where: { userId: null }, data: { userId: lucas.id } }),
      prisma.person.updateMany({ where: { userId: null }, data: { userId: lucas.id } }),
      prisma.transaction.updateMany({ where: { userId: null }, data: { userId: lucas.id } }),
    ]);
  }

  // Batch-check users missing default accounts, categories, or payment methods (avoids N+1 queries)
  const [allUsers, accountUsers, categoryUsers, pmUsers] = await Promise.all([
    prisma.user.findMany({ select: { id: true } }),
    prisma.account.groupBy({ by: ['userId'], where: { userId: { not: null } } }),
    prisma.category.groupBy({ by: ['userId'], where: { userId: { not: null } } }),
    prisma.paymentMethod.groupBy({ by: ['userId'], where: { userId: { not: null } } }),
  ]);

  const usersWithAccounts = new Set(accountUsers.map((g) => g.userId));
  const usersWithCategories = new Set(categoryUsers.map((g) => g.userId));
  const usersWithPaymentMethods = new Set(pmUsers.map((g) => g.userId));

  for (const u of allUsers) {
    if (u.id === lucas?.id) continue;

    if (!usersWithAccounts.has(u.id)) {
      await seedDefaultAccounts(u.id);
    }
    if (!usersWithCategories.has(u.id)) {
      await seedDefaultCategories(u.id);
    }
    if (!usersWithPaymentMethods.has(u.id)) {
      await seedDefaultPaymentMethods(u.id);
    }
  }
}

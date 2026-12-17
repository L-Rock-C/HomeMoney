import { prisma } from './prisma.js';

interface OwnershipCheckInput {
  userId: string;
  accountId?: string | null;
  categoryId?: string | null;
  personId?: string | null;
}

/**
 * Validates that referenced entities (account, category, person) exist and belong to the authenticated user.
 * Returns an error message string if any check fails, or null if all references are valid.
 */
export async function validateResourceOwnership({
  userId,
  accountId,
  categoryId,
  personId,
}: OwnershipCheckInput): Promise<string | null> {
  const checks: Array<Promise<string | null>> = [];

  if (accountId) {
    checks.push(
      prisma.account
        .findFirst({ where: { id: accountId, userId }, select: { id: true } })
        .then((acc) => (acc ? null : 'Carteira não encontrada ou não pertence ao usuário.'))
    );
  }

  if (categoryId) {
    checks.push(
      prisma.category
        .findFirst({ where: { id: categoryId, userId }, select: { id: true } })
        .then((cat) => (cat ? null : 'Categoria não encontrada ou não pertence ao usuário.'))
    );
  }

  if (personId) {
    checks.push(
      prisma.person
        .findFirst({ where: { id: personId, userId }, select: { id: true } })
        .then((person) => (person ? null : 'Contato não encontrado ou não pertence ao usuário.'))
    );
  }

  const results = await Promise.all(checks);
  return results.find((err) => err !== null) ?? null;
}

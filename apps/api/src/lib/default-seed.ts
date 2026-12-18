import { prisma } from './prisma.js';

export const DEFAULT_PAYMENT_METHODS = [
  'Pix',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
] as const;

export async function seedDefaultAccounts(userId: string) {
  await prisma.account.createMany({
    data: [
      { name: 'Carteira Principal', type: 'CHECKING', color: '#10B981', initialBalance: 0, userId },
      { name: 'Reserva de Emergência', type: 'SAVINGS', color: '#06B6D4', initialBalance: 0, userId },
    ],
  });
}

export async function seedDefaultCategories(userId: string) {
  await prisma.category.createMany({
    data: [
      { name: 'Alimentação', color: '#F59E0B', isIncome: false, userId },
      { name: 'Moradia & Contas', color: '#6366F1', isIncome: false, userId },
      { name: 'Transporte', color: '#3B82F6', isIncome: false, userId },
      { name: 'Lazer & Entretenimento', color: '#EC4899', isIncome: false, userId },
      { name: 'Saúde & Farmácia', color: '#EF4444', isIncome: false, userId },
      { name: 'Salário & Renda', color: '#10B981', isIncome: true, userId },
      { name: 'Outras Entradas', color: '#14B8A6', isIncome: true, userId },
      { name: 'Acerto de Contas', color: '#10B981', isIncome: true, userId },
    ],
  });
}

export async function seedDefaultPaymentMethods(userId: string) {
  await prisma.paymentMethod.createMany({
    data: DEFAULT_PAYMENT_METHODS.map((name) => ({ name, userId })),
  });
}

export async function seedDefaultUserData(userId: string) {
  await Promise.all([
    seedDefaultAccounts(userId),
    seedDefaultCategories(userId),
    seedDefaultPaymentMethods(userId),
  ]);
}

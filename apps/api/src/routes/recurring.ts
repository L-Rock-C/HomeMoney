import { FastifyPluginAsync } from 'fastify';
import { prisma } from '../lib/prisma.js';
import {
  createRecurringTransactionSchema,
  getMonthUtcRange,
  updateRecurringTransactionSchema,
} from '@homemoney/shared';
import { getRequestUserId, requireAuth } from '../lib/auth.js';
import { validateResourceOwnership } from '../lib/ownership.js';

export const recurringRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAuth);

  // List all recurring transactions with summary metrics
  app.get('/', async (request) => {
    const userId = await getRequestUserId(request);
    const { status } = request.query as { status?: string };

    const where: any = { userId };
    if (status && status !== 'ALL') {
      where.status = status;
    }

    const items = await prisma.recurringTransaction.findMany({
      where,
      include: {
        account: true,
        category: true,
      },
      orderBy: [{ type: 'asc' }, { recurrenceDay: 'asc' }, { description: 'asc' }],
    });

    let totalFixedIncomes = 0;
    let totalFixedExpenses = 0;
    let totalSubscriptions = 0;
    let activeCount = 0;
    let pausedCount = 0;

    for (const item of items) {
      if (item.status === 'ACTIVE') {
        activeCount++;
        // Normalize amount to monthly equivalent so YEARLY/WEEKLY items don't distort monthly projections
        const monthlyAmount =
          item.frequency === 'YEARLY'
            ? item.amount / 12
            : item.frequency === 'WEEKLY'
              ? (item.amount * 52) / 12
              : item.amount;

        if (item.type === 'INCOME') {
          totalFixedIncomes += monthlyAmount;
        } else {
          totalFixedExpenses += monthlyAmount;
          // Subscrições / Assinaturas: se a categoria tiver nome relacionado ou se for do tipo despesa
          const catName = item.category?.name?.toLowerCase() || '';
          if (
            catName.includes('assinatura') ||
            catName.includes('streaming') ||
            catName.includes('serviço') ||
            catName.includes('software') ||
            catName.includes('lazer')
          ) {
            totalSubscriptions += monthlyAmount;
          }
        }
      } else if (item.status === 'PAUSED') {
        pausedCount++;
      }
    }

    return {
      items,
      metrics: {
        totalFixedIncomes: Math.round(totalFixedIncomes * 100) / 100,
        totalFixedExpenses: Math.round(totalFixedExpenses * 100) / 100,
        totalSubscriptions: Math.round(totalSubscriptions * 100) / 100,
        netFreeBalance: Math.round((totalFixedIncomes - totalFixedExpenses) * 100) / 100,
        activeCount,
        pausedCount,
        totalCount: items.length,
      },
    };
  });

  // Create new recurring transaction
  app.post('/', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const parseResult = createRecurringTransactionSchema.safeParse(request.body);

    if (!parseResult.success) {
      return reply.status(400).send({ error: parseResult.error.format() });
    }

    const data = parseResult.data;
    const ownershipError = await validateResourceOwnership({
      userId,
      accountId: data.accountId,
      categoryId: data.categoryId,
    });
    if (ownershipError) {
      return reply.status(403).send({ error: ownershipError });
    }

    const created = await prisma.recurringTransaction.create({
      data: {
        description: data.description,
        amount: data.amount,
        type: data.type,
        frequency: data.frequency || 'MONTHLY',
        recurrenceDay: data.recurrenceDay,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
        autoGenerate: data.autoGenerate !== undefined ? data.autoGenerate : true,
        accountId: data.accountId,
        categoryId: data.categoryId,
        startDate: data.startDate ? new Date(data.startDate) : new Date(),
        endDate: data.endDate ? new Date(data.endDate) : null,
        status: 'ACTIVE',
        userId,
      },
      include: {
        account: true,
        category: true,
      },
    });

    return reply.status(201).send(created);
  });

  // Update existing recurring transaction
  app.put('/:id', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const { id } = request.params as { id: string };

    const parseResult = updateRecurringTransactionSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: parseResult.error.format() });
    }

    const existing = await prisma.recurringTransaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return reply.status(404).send({ error: 'Recorrência não encontrada' });
    }

    const data = parseResult.data;
    const ownershipError = await validateResourceOwnership({
      userId,
      accountId: data.accountId,
      categoryId: data.categoryId,
    });
    if (ownershipError) {
      return reply.status(403).send({ error: ownershipError });
    }

    const updated = await prisma.recurringTransaction.update({
      where: { id },
      data: {
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.amount !== undefined ? { amount: data.amount } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.frequency !== undefined ? { frequency: data.frequency } : {}),
        ...(data.recurrenceDay !== undefined ? { recurrenceDay: data.recurrenceDay } : {}),
        ...(data.paymentMethod !== undefined ? { paymentMethod: data.paymentMethod } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.autoGenerate !== undefined ? { autoGenerate: data.autoGenerate } : {}),
        ...(data.accountId !== undefined ? { accountId: data.accountId } : {}),
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.startDate !== undefined ? { startDate: data.startDate ? new Date(data.startDate) : null } : {}),
        ...(data.endDate !== undefined ? { endDate: data.endDate ? new Date(data.endDate) : null } : {}),
      },
      include: {
        account: true,
        category: true,
      },
    });

    return reply.status(200).send(updated);
  });

  // Toggle active/paused status
  app.patch('/:id/toggle', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const { id } = request.params as { id: string };

    const existing = await prisma.recurringTransaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return reply.status(404).send({ error: 'Recorrência não encontrada' });
    }

    const newStatus = existing.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';

    const updated = await prisma.recurringTransaction.update({
      where: { id },
      data: { status: newStatus },
      include: {
        account: true,
        category: true,
      },
    });

    return reply.status(200).send(updated);
  });

  // Delete recurring transaction
  app.delete('/:id', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const { id } = request.params as { id: string };

    const existing = await prisma.recurringTransaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return reply.status(404).send({ error: 'Recorrência não encontrada' });
    }

    await prisma.recurringTransaction.delete({
      where: { id },
    });

    return reply.status(200).send({ message: 'Recorrência removida com sucesso' });
  });

  // Generate / materialize transactions for a given month
  app.post('/generate-month', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const { month } = request.body as { month: string };

    const monthRange = getMonthUtcRange(month);
    if (!monthRange) {
      return reply.status(400).send({ error: 'Mês no formato YYYY-MM é obrigatório' });
    }

    const [yearNum, monthNum] = month.split('-').map(Number);
    // Número de dias no mês selecionado (UTC-safe)
    const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
    const { start: monthStart, end: monthEnd } = monthRange;

    // Busca todas as recorrências ativas do usuário
    const recurrings = await prisma.recurringTransaction.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        autoGenerate: true,
      },
    });

    // Busca transações já geradas neste mês para evitar duplicação
    const existingTransactions = await prisma.transaction.findMany({
      where: {
        userId,
        recurringId: { in: recurrings.map((r) => r.id) },
        dueDate: {
          gte: monthStart,
          lte: monthEnd,
        },
      },
      select: { recurringId: true, dueDate: true },
    });

    const existingRecurringSet = new Set(existingTransactions.map((t) => t.recurringId));
    const existingDateKeys = new Set(
      existingTransactions.map((t) => `${t.recurringId}:${t.dueDate.toISOString().slice(0, 10)}`)
    );
    const createdTransactions = [];
    let skipped = 0;

    for (const rec of recurrings) {
      // Respeita janela startDate / endDate da recorrência
      if (rec.startDate && monthEnd < rec.startDate) {
        skipped++;
        continue;
      }
      if (rec.endDate && monthStart > rec.endDate) {
        skipped++;
        continue;
      }

      // Determina as datas-alvo conforme a frequência
      const targetDates: Date[] = [];
      if (rec.frequency === 'YEARLY') {
        const expectedMonth = rec.startDate ? rec.startDate.getUTCMonth() + 1 : 1;
        if (monthNum !== expectedMonth) {
          skipped++;
          continue;
        }
        if (existingRecurringSet.has(rec.id)) {
          skipped++;
          continue;
        }
        const day = Math.min(Math.max(1, rec.recurrenceDay), daysInMonth);
        targetDates.push(new Date(Date.UTC(yearNum, monthNum - 1, day, 12, 0, 0)));
      } else if (rec.frequency === 'WEEKLY') {
        // Gera ocorrências semanais (a cada 7 dias dentro do mês, a partir do dia âncora 1..7)
        const anchorDay = ((Math.max(1, rec.recurrenceDay) - 1) % 7) + 1;
        for (let d = anchorDay; d <= daysInMonth; d += 7) {
          const candidate = new Date(Date.UTC(yearNum, monthNum - 1, d, 12, 0, 0));
          if (rec.startDate && candidate < rec.startDate) continue;
          if (rec.endDate && candidate > rec.endDate) continue;
          const dateKey = `${rec.id}:${candidate.toISOString().slice(0, 10)}`;
          if (existingDateKeys.has(dateKey)) {
            skipped++;
            continue;
          }
          targetDates.push(candidate);
        }
      } else {
        // MONTHLY (padrão)
        if (existingRecurringSet.has(rec.id)) {
          skipped++;
          continue;
        }
        const day = Math.min(Math.max(1, rec.recurrenceDay), daysInMonth);
        const candidate = new Date(Date.UTC(yearNum, monthNum - 1, day, 12, 0, 0));
        if (rec.endDate && candidate > rec.endDate) {
          skipped++;
          continue;
        }
        targetDates.push(candidate);
      }

      for (const targetDate of targetDates) {
        const t = await prisma.transaction.create({
          data: {
            description: rec.description,
            amount: rec.amount,
            type: rec.type,
            purchaseDate: targetDate,
            dueDate: targetDate,
            paid: false,
            paymentMethod: rec.paymentMethod,
            notes: rec.notes ? `[Recorrência] ${rec.notes}` : '[Recorrência Automática]',
            accountId: rec.accountId,
            categoryId: rec.categoryId,
            totalInstallments: 1,
            recurringId: rec.id,
            userId,
          },
          include: {
            account: true,
            category: true,
          },
        });

        createdTransactions.push(t);
      }
    }

    return reply.status(200).send({
      message: `${createdTransactions.length} transações geradas para ${month}`,
      createdCount: createdTransactions.length,
      skippedCount: skipped,
      transactions: createdTransactions,
    });
  });
};

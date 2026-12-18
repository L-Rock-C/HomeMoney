import { FastifyPluginAsync } from 'fastify';
import { prisma } from '../lib/prisma.js';
import {
  addMonthsSafe,
  createTransactionSchema,
  getMonthUtcRange,
  updateTransactionSchema,
} from '@homemoney/shared';
import { randomUUID } from 'crypto';
import { getRequestUserId, requireAuth } from '../lib/auth.js';
import { validateResourceOwnership } from '../lib/ownership.js';

export const transactionsRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAuth);

  // List transactions with filtering
  app.get('/', async (request) => {
    const userId = await getRequestUserId(request);
    const query = request.query as {
      month?: string; // YYYY-MM
      startDate?: string;
      endDate?: string;
      type?: string;
      accountId?: string;
      categoryId?: string;
      personId?: string;
      paid?: string;
    };

    const where: any = { userId };

    if (query.month) {
      const range = getMonthUtcRange(query.month);
      if (range) {
        where.dueDate = { gte: range.start, lte: range.end };
      }
    } else if (query.startDate || query.endDate) {
      where.dueDate = {};
      if (query.startDate) where.dueDate.gte = new Date(query.startDate + 'T00:00:00Z');
      if (query.endDate) where.dueDate.lte = new Date(query.endDate + 'T23:59:59Z');
    }

    if (query.type) where.type = query.type;
    if (query.accountId) where.accountId = query.accountId;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.personId) where.personId = query.personId;
    if (query.paid !== undefined) where.paid = query.paid === 'true';

    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        account: true,
        category: true,
        person: true,
      },
      orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
    });

    return transactions.map((t) => ({
      ...t,
      purchaseDate: t.purchaseDate.toISOString().split('T')[0],
      dueDate: t.dueDate.toISOString().split('T')[0],
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));
  });

  // Create transaction (supports multi-installment generation)
  app.post('/', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const parseResult = createTransactionSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: parseResult.error.format() });
    }

    const data = parseResult.data;
    const ownershipError = await validateResourceOwnership({
      userId,
      accountId: data.accountId,
      categoryId: data.categoryId,
      personId: data.personId,
    });
    if (ownershipError) {
      return reply.status(403).send({ error: ownershipError });
    }

    const installments = data.totalInstallments || 1;
    const pDate = new Date(data.purchaseDate + 'T12:00:00Z');
    const baseDueDate = new Date(data.dueDate + 'T12:00:00Z');

    if (installments <= 1) {
      const transaction = await prisma.transaction.create({
        data: {
          description: data.description,
          amount: data.amount,
          type: data.type,
          purchaseDate: pDate,
          dueDate: baseDueDate,
          paid: data.paid,
          paymentMethod: data.paymentMethod,
          notes: data.notes,
          accountId: data.accountId,
          categoryId: data.categoryId,
          personId: data.personId || null,
          totalInstallments: 1,
          userId,
        },
        include: { account: true, category: true, person: true },
      });

      // Se o lançamento envolver um contato vinculado a outro usuário real, gera notificação para reconhecimento
      if (data.personId) {
        try {
          const person = await prisma.person.findUnique({
            where: { id: data.personId },
            select: { id: true, name: true, linkedUserId: true },
          });

          if (person && person.linkedUserId && person.linkedUserId !== userId) {
            await prisma.transferNotification.create({
              data: {
                senderId: userId,
                receiverId: person.linkedUserId,
                transactionId: transaction.id,
                description: data.description,
                amount: data.amount,
                type: data.type,
                date: pDate,
                paymentMethod: data.paymentMethod,
                notes: data.notes,
                status: 'PENDING',
              },
            });
          }
        } catch (err) {
          console.error('Erro ao criar notificação de transferência vinculada:', err);
        }
      }

      return reply.status(201).send(transaction);
    }

    // Multiple installments (exact cent distribution + safe month clamping + atomic transaction)
    const groupId = randomUUID();
    const totalCents = Math.round(data.amount * 100);
    const baseCents = Math.floor(totalCents / installments);
    const remainderCents = totalCents - baseCents * installments;

    const createdList = await prisma.$transaction(
      Array.from({ length: installments }, (_, idx) => {
        const i = idx + 1;
        const instDueDate = addMonthsSafe(baseDueDate, idx);
        const centsForThisInstallment = baseCents + (idx < remainderCents ? 1 : 0);
        const instAmount = centsForThisInstallment / 100;

        return prisma.transaction.create({
          data: {
            description: `${data.description} (${i}/${installments})`,
            amount: instAmount,
            type: data.type,
            purchaseDate: pDate,
            dueDate: instDueDate,
            paid: i === 1 ? data.paid : false,
            paymentMethod: data.paymentMethod,
            notes: data.notes,
            accountId: data.accountId,
            categoryId: data.categoryId,
            personId: data.personId || null,
            currentInstallment: i,
            totalInstallments: installments,
            installmentGroupId: groupId,
            userId,
          },
        });
      })
    );

    return reply.status(201).send({
      message: `${installments} parcelas criadas com sucesso`,
      groupId,
      transactions: createdList,
    });
  });

  // Toggle paid status
  app.patch('/:id/toggle-paid', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const { id } = request.params as { id: string };
    const current = await prisma.transaction.findFirst({ where: { id, userId } });
    if (!current) {
      return reply.status(404).send({ error: 'Transação não encontrada' });
    }

    const updated = await prisma.transaction.update({
      where: { id },
      data: { paid: !current.paid },
      include: { account: true, category: true, person: true },
    });

    return reply.send(updated);
  });

  // Update transaction (Full Edit, with optional scope for installments)
  app.patch('/:id', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const { id } = request.params as { id: string };
    const query = request.query as { scope?: 'SINGLE' | 'FUTURE' | 'ALL' };
    const current = await prisma.transaction.findFirst({ where: { id, userId } });
    if (!current) {
      return reply.status(404).send({ error: 'Transação não encontrada' });
    }

    const parseResult = updateTransactionSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: parseResult.error.format() });
    }

    const body = parseResult.data;
    const ownershipError = await validateResourceOwnership({
      userId,
      accountId: body.accountId,
      categoryId: body.categoryId,
      personId: body.personId,
    });
    if (ownershipError) {
      return reply.status(403).send({ error: ownershipError });
    }

    const scope = body.scope || query.scope || 'SINGLE';

    const data: Record<string, unknown> = {};
    if (body.description !== undefined) data.description = body.description;
    if (body.amount !== undefined) data.amount = body.amount;
    if (body.type !== undefined) data.type = body.type;
    if (body.purchaseDate !== undefined) data.purchaseDate = new Date(body.purchaseDate + 'T12:00:00Z');
    if (body.dueDate !== undefined) data.dueDate = new Date(body.dueDate + 'T12:00:00Z');
    if (body.paid !== undefined) data.paid = body.paid;
    if (body.paymentMethod !== undefined) data.paymentMethod = body.paymentMethod;
    if (body.notes !== undefined) data.notes = body.notes;
    if (body.accountId !== undefined) data.accountId = body.accountId;
    if (body.categoryId !== undefined) data.categoryId = body.categoryId;
    if (body.personId !== undefined) data.personId = body.personId || null;

    // Update target transaction
    const updated = await prisma.transaction.update({
      where: { id },
      data,
      include: { account: true, category: true, person: true },
    });

    // If part of an installment group and scope is FUTURE or ALL, propagate common attributes
    if (current.installmentGroupId && (scope === 'FUTURE' || scope === 'ALL')) {
      const commonUpdate: any = {};
      if (body.categoryId !== undefined) commonUpdate.categoryId = body.categoryId;
      if (body.accountId !== undefined) commonUpdate.accountId = body.accountId;
      if (body.paymentMethod !== undefined) commonUpdate.paymentMethod = body.paymentMethod;
      if (body.notes !== undefined) commonUpdate.notes = body.notes;
      if (body.personId !== undefined) commonUpdate.personId = body.personId || null;

      // Extract base description if provided to preserve (X/N) format for siblings
      let baseDescription: string | null = null;
      if (body.description !== undefined) {
        baseDescription = body.description.replace(/\s*\(\d+\/\d+\)$/, '').trim();
      }

      const whereGroup: any = {
        installmentGroupId: current.installmentGroupId,
        userId,
        id: { not: id },
      };

      if (scope === 'FUTURE') {
        const currentInst = current.currentInstallment || 1;
        whereGroup.currentInstallment = { gt: currentInst };
      }

      if (Object.keys(commonUpdate).length > 0) {
        await prisma.transaction.updateMany({
          where: whereGroup,
          data: commonUpdate,
        });
      }

      if (baseDescription) {
        const siblings = await prisma.transaction.findMany({
          where: whereGroup,
          select: { id: true, currentInstallment: true, totalInstallments: true },
        });

        for (const sibling of siblings) {
          const newDesc = `${baseDescription} (${sibling.currentInstallment || 1}/${sibling.totalInstallments || current.totalInstallments || 1})`;
          await prisma.transaction.update({
            where: { id: sibling.id },
            data: { description: newDesc },
          });
        }
      }
    }

    return reply.send(updated);
  });

  // Delete transaction (supports scope for installments)
  app.delete('/:id', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const { id } = request.params as { id: string };
    const { scope } = (request.query as { scope?: 'SINGLE' | 'FUTURE' | 'ALL' }) || {};

    const current = await prisma.transaction.findFirst({ where: { id, userId } });
    if (!current) {
      return reply.status(404).send({ error: 'Transação não encontrada' });
    }

    if (current.installmentGroupId && scope && scope !== 'SINGLE') {
      if (scope === 'ALL') {
        const result = await prisma.transaction.deleteMany({
          where: {
            installmentGroupId: current.installmentGroupId,
            userId,
          },
        });
        return reply.status(200).send({ deletedCount: result.count, scope: 'ALL' });
      }

      if (scope === 'FUTURE') {
        const currentInst = current.currentInstallment || 1;
        const result = await prisma.transaction.deleteMany({
          where: {
            installmentGroupId: current.installmentGroupId,
            userId,
            currentInstallment: { gte: currentInst },
          },
        });
        return reply.status(200).send({ deletedCount: result.count, scope: 'FUTURE' });
      }
    }

    await prisma.transaction.delete({ where: { id } });
    return reply.status(204).send();
  });

  // Helper para construir filtros de exclusão em massa
  function buildBulkFilter(userId: string, body: any) {
    const where: any = { userId };
    if (!body || body.scope === 'ALL') {
      return where;
    }
    if (body.month) {
      const range = getMonthUtcRange(body.month);
      if (range) {
        where.dueDate = { gte: range.start, lte: range.end };
      }
    } else if (body.startDate || body.endDate) {
      where.dueDate = {};
      if (body.startDate) where.dueDate.gte = new Date(queryDateToISO(body.startDate, '00:00:00Z'));
      if (body.endDate) where.dueDate.lte = new Date(queryDateToISO(body.endDate, '23:59:59Z'));
    }

    if (body.accountId && body.accountId !== 'ALL') where.accountId = body.accountId;
    if (body.categoryId && body.categoryId !== 'ALL') where.categoryId = body.categoryId;
    if (body.personId && body.personId !== 'ALL') where.personId = body.personId;
    if (body.type && body.type !== 'ALL') where.type = body.type;
    if (body.paid !== undefined && body.paid !== 'ALL' && body.paid !== null) {
      where.paid = body.paid === true || body.paid === 'true';
    }

    return where;
  }

  function queryDateToISO(d: string, timeSuffix: string) {
    return d.includes('T') ? d : `${d}T${timeSuffix}`;
  }

  // Preview de exclusão em massa (Zona de Perigo)
  app.post('/bulk-delete-preview', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const body = (request.body as any) || {};
    const where = buildBulkFilter(userId, body);

    const [count, aggregate] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.aggregate({
        where,
        _sum: { amount: true },
      }),
    ]);

    return reply.send({
      count,
      totalAmount: aggregate._sum.amount || 0,
    });
  });

  // Executar exclusão em massa (Zona de Perigo)
  app.post('/bulk-delete', async (request, reply) => {
    const userId = await getRequestUserId(request);
    const body = (request.body as any) || {};
    const where = buildBulkFilter(userId, body);

    const result = await prisma.transaction.deleteMany({ where });

    return reply.send({
      deletedCount: result.count,
    });
  });
};

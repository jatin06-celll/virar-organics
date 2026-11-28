import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { todayIstDateString } from '../utils/istDate.js';

const uuidSchema = z.string().uuid();

function assertLeadUuid(id) {
  if (!uuidSchema.safeParse(id).success) {
    throw new AppError(404, 'Lead not found', 'NOT_FOUND');
  }
}

export function formatLead(lead) {
  return {
    id: lead.id,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    productId: lead.productId,
    productName: lead.productName,
    quantity: lead.quantity,
    message: lead.message,
    status: lead.status,
    followUpDate: lead.followUpDate ? lead.followUpDate.toISOString().slice(0, 10) : null,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
  };
}

export function formatLeadNote(note) {
  return {
    id: note.id,
    text: note.text,
    isSystem: note.isSystem,
    createdAt: note.createdAt.toISOString(),
    author: note.author ? { id: note.author.id, name: note.author.name } : null,
  };
}

export async function createPublicLead({
  name,
  phone,
  email,
  productId,
  quantity,
  message,
  website,
}) {
  // Honeypot: bots often fill hidden fields; return normal 201 without persisting anything.
  if (website && website.length > 0) {
    return {
      id: crypto.randomUUID(),
      message: 'Thanks! Our team will contact you soon.',
    };
  }

  let productName = null;
  if (productId) {
    const product = await prisma.product.findFirst({
      where: { id: productId, isActive: true },
      select: { id: true, name: true },
    });

    if (!product) {
      throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
        details: [{ field: 'productId', message: 'Selected product is not available' }],
      });
    }

    // Store productName snapshot so the lead stays readable if the product changes later.
    productName = product.name;
  }

  const lead = await prisma.lead.create({
    data: {
      name,
      phone,
      email,
      productId: productId || null,
      productName,
      quantity,
      message: message || '',
      status: 'NEW',
      followUpDate: null,
    },
    select: { id: true },
  });

  return {
    id: lead.id,
    message: 'Thanks! Our team will contact you soon.',
  };
}

export async function listLeads({ status, search, page, pageSize }) {
  const where = {};
  if (status) {
    where.status = status;
  }
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { productName: { contains: search, mode: 'insensitive' } },
    ];
  }

  const skip = (page - 1) * pageSize;
  const [rows, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
    }),
    prisma.lead.count({ where }),
  ]);

  return {
    items: rows.map(formatLead),
    page,
    pageSize,
    total,
  };
}

export async function getTodayLeads(now = new Date()) {
  const todayStr = todayIstDateString(now);
  const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

  const rows = await prisma.lead.findMany({
    where: {
      status: { notIn: ['CONVERTED', 'LOST'] },
      followUpDate: { lte: todayDate },
    },
    orderBy: [{ followUpDate: 'asc' }, { createdAt: 'asc' }],
  });

  const today = [];
  const overdue = [];

  for (const row of rows) {
    const formatted = formatLead(row);
    if (formatted.followUpDate === todayStr) {
      today.push(formatted);
    } else {
      overdue.push(formatted);
    }
  }

  return { today, overdue };
}

export async function getLeadById(id) {
  assertLeadUuid(id);

  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      notes: {
        orderBy: { createdAt: 'desc' },
        include: { author: { select: { id: true, name: true } } },
      },
    },
  });

  if (!lead) {
    throw new AppError(404, 'Lead not found', 'NOT_FOUND');
  }

  return {
    lead: formatLead(lead),
    notes: lead.notes.map(formatLeadNote),
  };
}

export async function updateLead(id, { status, followUpDate }, actor) {
  assertLeadUuid(id);

  const updatedLead = await prisma.$transaction(
    async (tx) => {
      const current = await tx.lead.findUnique({ where: { id } });
      if (!current) {
        throw new AppError(404, 'Lead not found', 'NOT_FOUND');
      }

      const data = {};
      if (status !== undefined) {
        data.status = status;
      }
      if (followUpDate !== undefined) {
        data.followUpDate = followUpDate === null ? null : new Date(`${followUpDate}T00:00:00.000Z`);
      }

      const updated = await tx.lead.update({
        where: { id },
        data,
      });

      if (status !== undefined && status !== current.status) {
        await tx.leadNote.create({
          data: {
            leadId: id,
            authorId: actor.id,
            isSystem: true,
            text: `Status changed from ${current.status} to ${status} by ${actor.name}`,
          },
        });
      }

      if (followUpDate !== undefined) {
        const oldDateStr = current.followUpDate
          ? current.followUpDate.toISOString().slice(0, 10)
          : null;
        if (followUpDate !== oldDateStr) {
          await tx.leadNote.create({
            data: {
              leadId: id,
              authorId: actor.id,
              isSystem: true,
              text: followUpDate
                ? `Follow-up set to ${followUpDate} by ${actor.name}`
                : `Follow-up cleared by ${actor.name}`,
            },
          });
        }
      }

      return updated;
    },
    { timeout: 15000 }
  );

  return { lead: formatLead(updatedLead) };
}

export async function addLeadNote(id, text, actor) {
  assertLeadUuid(id);

  const existing = await prisma.lead.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError(404, 'Lead not found', 'NOT_FOUND');
  }

  const note = await prisma.leadNote.create({
    data: {
      leadId: id,
      authorId: actor.id,
      text,
      isSystem: false,
    },
    include: { author: { select: { id: true, name: true } } },
  });

  return { note: formatLeadNote(note) };
}

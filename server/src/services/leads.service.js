import crypto from 'node:crypto';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';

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

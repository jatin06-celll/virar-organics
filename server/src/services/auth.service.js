import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const BCRYPT_ROUNDS = 10;
// Pre-computed dummy hash so login takes constant time even when the email does not exist.
const DUMMY_PASSWORD_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8hN6p9w0y5P7eV2bW6cW3bA8fS0e6a';

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function signToken(userId) {
  // Store only the subject (user id) in the JWT; roles and active status are loaded
  // fresh from the DB on every request so changes take effect immediately.
  return jwt.sign({ sub: userId }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

export async function registerUser({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'Email is already registered', 'EMAIL_TAKEN');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        // Public registration always creates CUSTOMER regardless of any body fields.
        role: 'CUSTOMER',
      },
    });

    return {
      token: signToken(user.id),
      user: sanitizeUser(user),
    };
  } catch (err) {
    // Handle concurrent registrations racing past the initial findUnique check.
    if (err?.code === 'P2002') {
      throw new AppError(409, 'Email is already registered', 'EMAIL_TAKEN');
    }
    throw err;
  }
}

export async function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  // Always run bcrypt.compare to avoid leaking whether an email exists via timing.
  const hashToCheck = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
  const passwordMatches = await bcrypt.compare(password, hashToCheck);

  if (!user || !user.isActive || !passwordMatches) {
    throw new AppError(401, 'Invalid email or password', 'UNAUTHORIZED');
  }

  return {
    token: signToken(user.id),
    user: sanitizeUser(user),
  };
}

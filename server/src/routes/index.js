import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import authRoutes from './auth.routes.js';
import catalogRoutes from './catalog.routes.js';
import leadsRoutes from './leads.routes.js';
import orderRoutes from './order.routes.js';
import adminRoutes from './admin.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

router.use('/auth', authRoutes);
router.use('/', catalogRoutes);
router.use('/leads', leadsRoutes);
router.use('/orders', orderRoutes);
router.use('/admin', adminRoutes);

// Dev/test-only guard verification routes; never exposed in production.
if (env.NODE_ENV !== 'production') {
  router.get('/_test/admin', requireAuth, requireRole('ADMIN'), (req, res) => {
    res.json({ ok: true, role: req.user.role });
  });
  router.get('/_test/sales', requireAuth, requireRole('SALES'), (req, res) => {
    res.json({ ok: true, role: req.user.role });
  });
  router.get('/_test/customer', requireAuth, requireRole('CUSTOMER'), (req, res) => {
    res.json({ ok: true, role: req.user.role });
  });
}

export default router;

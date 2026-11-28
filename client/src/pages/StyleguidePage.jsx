import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  EmptyState,
  FormField,
  Input,
  Modal,
  PageHeader,
  Pagination,
  QuantityStepper,
  Select,
  Skeleton,
  Spinner,
  StatusBadge,
  Table,
  Textarea,
} from '../components/ui/index.js';
import { formatDate, formatDateTime, formatPaise } from '../utils/format.js';
import { usePageTitle } from '../hooks/usePageTitle.js';

export function StyleguidePage() {
  usePageTitle('Styleguide');
  const [qty, setQty] = useState(2);
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Virar Organics UI Styleguide"
        subtitle="Dev-only component showcase for the design system."
        actions={
          <Button onClick={() => toast.success('Toast notifications are working!')}>
            Trigger Toast
          </Button>
        }
      />

      <Card className="space-y-4 p-5">
        <h2 className="text-base font-semibold text-slate-900">Buttons & Quantity</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <QuantityStepper value={qty} onChange={setQty} />
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="text-base font-semibold text-slate-900">Badges & Statuses</h2>
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral">Neutral</Badge>
          <Badge variant="primary">Organic</Badge>
          <Badge variant="accent">Only 1 left</Badge>
          <Badge variant="danger">Out of stock</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => (
            <StatusBadge key={s} status={s} type="order" />
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {['NEW', 'CONTACTED', 'CONVERTED', 'LOST'].map((s) => (
            <StatusBadge key={s} status={s} type="lead" />
          ))}
        </div>
      </Card>

      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <FormField label="Full Name" htmlFor="sg-name" required hint="As on shipping label">
          <Input id="sg-name" placeholder="Aarav Sharma" />
        </FormField>
        <FormField label="Category" htmlFor="sg-cat" error="Please choose a category">
          <Select id="sg-cat" error>
            <option value="">Select category</option>
            <option value="oils">Oils and Ghee</option>
          </Select>
        </FormField>
        <FormField label="Message" htmlFor="sg-msg" className="sm:col-span-2">
          <Textarea id="sg-msg" placeholder="Bulk enquiry notes..." />
        </FormField>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="text-base font-semibold text-slate-900">Formatting & Loading</h2>
        <p className="text-sm text-slate-700 price-tabular">
          Price: <strong>{formatPaise(125000)}</strong> · Date: {formatDate('2026-11-28')} · DateTime:{' '}
          {formatDateTime('2026-11-28T11:15:00.000Z')}
        </p>
        <div className="flex items-center gap-4">
          <Spinner />
          <Skeleton className="h-6 w-48" />
        </div>
      </Card>

      <Table>
        <thead className="border-b border-borderWarm bg-canvas text-xs uppercase text-slate-500">
          <tr>
            <th className="px-4 py-3">Product</th>
            <th className="px-4 py-3">Price</th>
            <th className="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-borderWarm">
          <tr>
            <td className="px-4 py-3 font-medium">A2 Gir Cow Bilona Ghee</td>
            <td className="px-4 py-3 price-tabular">{formatPaise(95000)}</td>
            <td className="px-4 py-3">
              <StatusBadge status="PAID" type="order" />
            </td>
          </tr>
        </tbody>
      </Table>

      <Pagination page={page} pageSize={12} total={36} onPageChange={setPage} />

      <EmptyState
        title="No orders yet"
        message="This is how an empty state looks with an optional action button."
        actionLabel="Open Modal"
        onAction={() => setModalOpen(true)}
      />

      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => setModalOpen(true)}>
          Open Modal
        </Button>
        <Button variant="secondary" onClick={() => setConfirmOpen(true)}>
          Open ConfirmDialog
        </Button>
        <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
          Open Drawer
        </Button>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Sample Modal">
        <p className="text-sm text-slate-600">Modal body content.</p>
      </Modal>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          toast.success('Confirmed');
          setConfirmOpen(false);
        }}
        title="Cancel order?"
        message="This will return reserved stock back to inventory."
      />
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Sample Drawer">
        <p className="text-sm text-slate-600">Drawer content.</p>
      </Drawer>
    </div>
  );
}

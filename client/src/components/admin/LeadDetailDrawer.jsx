import { useState } from 'react';
import { Mail, MessageCircle, Phone, Send, X } from 'lucide-react';
import {
  Badge,
  Button,
  Drawer,
  Input,
  Select,
  Spinner,
  StatusBadge,
  Textarea,
} from '../ui/index.js';
import { cn } from '../../utils/cn.js';
import { formatDate, formatDateTime, todayIstDateString } from '../../utils/format.js';

const LEAD_STATUS_OPTIONS = [
  { value: 'NEW', label: 'New' },
  { value: 'CONTACTED', label: 'Contacted' },
  { value: 'CONVERTED', label: 'Converted' },
  { value: 'LOST', label: 'Lost' },
];

function toWhatsappDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function LeadDetailDrawer({
  open,
  onClose,
  lead,
  notes = [],
  isLoading = false,
  onUpdateLead,
  isUpdatingLead = false,
  onAddNote,
  isAddingNote = false,
}) {
  const [noteText, setNoteText] = useState('');
  const [noteError, setNoteError] = useState('');
  const [dateError, setDateError] = useState('');

  const todayStr = todayIstDateString();
  const waDigits = lead ? toWhatsappDigits(lead.phone) : '';

  const handleDateChange = (nextDate) => {
    if (!lead) return;
    if (!nextDate) {
      setDateError('');
      onUpdateLead(lead.id, { followUpDate: null });
      return;
    }
    if (nextDate < todayStr) {
      setDateError('Follow-up date cannot be in the past');
      return;
    }
    setDateError('');
    onUpdateLead(lead.id, { followUpDate: nextDate });
  };

  const submitNote = async () => {
    if (!lead) return;
    const trimmed = noteText.trim();
    if (!trimmed) {
      setNoteError('Note cannot be empty');
      return;
    }
    if (trimmed.length > 1000) {
      setNoteError('Note must be at most 1000 characters');
      return;
    }
    setNoteError('');
    await onAddNote(lead.id, trimmed);
    setNoteText('');
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={lead ? lead.name : 'Lead Details'}
      side="right"
      widthClass="w-full max-w-lg"
    >
      {isLoading && !lead ? (
        <div className="flex min-h-[200px] items-center justify-center">
          <Spinner />
        </div>
      ) : !lead ? (
        <p className="text-sm text-red-600">Could not load lead details.</p>
      ) : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borderWarm pb-3">
            <div>
              <p className="text-base font-semibold text-slate-900">{lead.name}</p>
              <p className="text-xs text-slate-500">
                {lead.productName ? `${lead.productName} × ${lead.quantity}` : `Qty: ${lead.quantity}`}
              </p>
            </div>
            <StatusBadge status={lead.status} type="lead" />
          </div>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Contact
            </h3>
            <div className="flex flex-wrap gap-2">
              <a
                href={`tel:${lead.phone}`}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-borderWarm bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Phone className="h-3.5 w-3.5 text-primary-700" />
                {lead.phone}
              </a>
              <a
                href={`mailto:${lead.email}`}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-borderWarm bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Mail className="h-3.5 w-3.5 text-primary-700" />
                {lead.email}
              </a>
              <a
                href={`https://wa.me/91${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-3 rounded-xl border border-borderWarm bg-slate-50/70 p-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="lead-status" className="block text-xs font-medium text-slate-700">
                Status
              </label>
              <Select
                id="lead-status"
                value={lead.status}
                disabled={isUpdatingLead}
                onChange={(e) => onUpdateLead(lead.id, { status: e.target.value })}
              >
                {LEAD_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="lead-followup" className="block text-xs font-medium text-slate-700">
                Follow-up date
              </label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="lead-followup"
                  type="date"
                  min={todayStr}
                  value={lead.followUpDate || ''}
                  disabled={isUpdatingLead}
                  onChange={(e) => handleDateChange(e.target.value)}
                  error={dateError}
                />
                {lead.followUpDate && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Clear follow-up date"
                    disabled={isUpdatingLead}
                    onClick={() => handleDateChange('')}
                    className="px-2"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
              {dateError && (
                <p className="text-xs font-medium text-red-600" role="alert">
                  {dateError}
                </p>
              )}
            </div>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Original Message
            </h3>
            <div className="rounded-xl border border-borderWarm bg-white p-3 text-slate-700 whitespace-pre-wrap">
              {lead.message ? lead.message : <span className="text-slate-400">No message provided.</span>}
            </div>
            <p className="text-xs text-slate-500">
              Submitted {formatDateTime(lead.createdAt)}
              {lead.followUpDate ? ` • Follow-up: ${formatDate(lead.followUpDate)}` : ''}
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Add Note
            </h3>
            <div className="space-y-2">
              <Textarea
                aria-label="Add note"
                rows={3}
                maxLength={1000}
                placeholder="Write a call summary or next step... (Ctrl+Enter to save)"
                value={noteText}
                disabled={isAddingNote}
                error={noteError}
                onChange={(e) => {
                  setNoteText(e.target.value);
                  if (noteError) setNoteError('');
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    submitNote();
                  }
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500">{noteText.length}/1000</span>
                <Button size="sm" onClick={submitNote} loading={isAddingNote}>
                  <Send className="h-3.5 w-3.5" />
                  Save note
                </Button>
              </div>
              {noteError && (
                <p className="text-xs font-medium text-red-600" role="alert">
                  {noteError}
                </p>
              )}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Notes Timeline
            </h3>
            {notes.length === 0 ? (
              <p className="text-xs text-slate-500">No notes yet.</p>
            ) : (
              <div className="space-y-2">
                {notes.map((note) =>
                  note.isSystem ? (
                    <div
                      key={note.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">System</Badge>
                        <span className="whitespace-pre-wrap">{note.text}</span>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {formatDateTime(note.createdAt)}
                      </span>
                    </div>
                  ) : (
                    <div
                      key={note.id}
                      className={cn(
                        'rounded-xl border border-borderWarm bg-white p-3 space-y-1'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {note.author?.name || 'Team'}
                        </span>
                        <span className="text-slate-500">{formatDateTime(note.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-700 whitespace-pre-wrap">{note.text}</p>
                    </div>
                  )
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </Drawer>
  );
}

import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  addLeadNoteApi,
  getLeadByIdApi,
  getLeadsApi,
  getTodayLeadsApi,
  updateLeadApi,
} from '../../api/leads.js';
import { LeadDetailDrawer } from '../../components/admin/LeadDetailDrawer.jsx';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Skeleton,
  StatusBadge,
  Table,
} from '../../components/ui/index.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';
import { cn } from '../../utils/cn.js';
import { formatDate } from '../../utils/format.js';

const LEAD_STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'NEW', label: 'New' },
  { key: 'CONTACTED', label: 'Contacted' },
  { key: 'CONVERTED', label: 'Converted' },
  { key: 'LOST', label: 'Lost' },
];

export function AdminLeadsPage() {
  usePageTitle('Leads CRM');
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [selectedLeadId, setSelectedLeadId] = useState(null);

  const debouncedSearch = useDebounce(searchInput.trim(), 400);

  const todayQuery = useQuery({
    queryKey: ['leads', 'today'],
    queryFn: getTodayLeadsApi,
    refetchOnWindowFocus: true,
  });

  const leadsQuery = useQuery({
    queryKey: ['leads', { status: statusFilter, search: debouncedSearch, page }],
    queryFn: () =>
      getLeadsApi({
        status: statusFilter || undefined,
        search: debouncedSearch || undefined,
        page,
        pageSize: 12,
      }),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });

  const leadDetailQuery = useQuery({
    queryKey: ['lead', selectedLeadId],
    queryFn: () => getLeadByIdApi(selectedLeadId),
    enabled: Boolean(selectedLeadId),
    refetchOnWindowFocus: true,
  });

  const updateLeadMutation = useMutation({
    mutationFn: ({ id, payload }) => updateLeadApi(id, payload),
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: ['lead', id] });
      await queryClient.cancelQueries({ queryKey: ['leads'] });

      const previousDetail = queryClient.getQueryData(['lead', id]);
      const previousLists = queryClient.getQueriesData({ queryKey: ['leads'] });

      if (previousDetail?.lead) {
        queryClient.setQueryData(['lead', id], {
          ...previousDetail,
          lead: { ...previousDetail.lead, ...payload },
        });
      }

      queryClient.setQueriesData({ queryKey: ['leads'] }, (old) => {
        if (!old || !Array.isArray(old.items)) return old;
        return {
          ...old,
          items: old.items.map((item) => (item.id === id ? { ...item, ...payload } : item)),
        };
      });

      return { previousDetail, previousLists };
    },
    onError: (err, variables, context) => {
      if (context?.previousDetail) {
        queryClient.setQueryData(['lead', variables.id], context.previousDetail);
      }
      if (context?.previousLists) {
        for (const [key, data] of context.previousLists) {
          queryClient.setQueryData(key, data);
        }
      }
      toast.error(err?.message || 'Failed to update lead');
    },
    onSuccess: (data, variables) => {
      if (data?.lead) {
        const existing = queryClient.getQueryData(['lead', variables.id]);
        if (existing) {
          queryClient.setQueryData(['lead', variables.id], {
            ...existing,
            lead: data.lead,
          });
        }
      }
      toast.success('Lead updated');
    },
    onSettled: (_data, _err, variables) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['leads', 'today'] });
      queryClient.invalidateQueries({ queryKey: ['lead', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: ({ id, text }) => addLeadNoteApi(id, { text }),
    onSuccess: (data, variables) => {
      if (data?.note) {
        queryClient.setQueryData(['lead', variables.id], (old) => {
          if (!old) return old;
          return {
            ...old,
            notes: [data.note, ...(old.notes || [])],
          };
        });
      }
      queryClient.invalidateQueries({ queryKey: ['lead', variables.id] });
      toast.success('Note saved');
    },
    onError: (err) => {
      toast.error(err?.message || 'Failed to save note');
    },
  });

  const todayLeads = todayQuery.data?.today ?? [];
  const overdueLeads = todayQuery.data?.overdue ?? [];
  const hasFollowUps = todayLeads.length > 0 || overdueLeads.length > 0;

  const leads = leadsQuery.data?.items ?? [];
  const total = leadsQuery.data?.total ?? 0;
  const pageSize = leadsQuery.data?.pageSize ?? 12;

  const listRowLead =
    leads.find((l) => l.id === selectedLeadId) ||
    todayLeads.find((l) => l.id === selectedLeadId) ||
    overdueLeads.find((l) => l.id === selectedLeadId) ||
    null;

  const activeLead = leadDetailQuery.data?.lead || listRowLead;
  const activeNotes = leadDetailQuery.data?.notes ?? [];

  const renderFollowUpItem = (lead, isOverdue) => (
    <button
      key={lead.id}
      type="button"
      onClick={() => setSelectedLeadId(lead.id)}
      className={cn(
        'flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors',
        isOverdue
          ? 'border-red-200 bg-red-50/70 hover:bg-red-50'
          : 'border-borderWarm bg-white hover:bg-primary-50/40'
      )}
    >
      <div className="min-w-0">
        <p className={cn('truncate font-medium', isOverdue ? 'text-red-900' : 'text-slate-900')}>
          {lead.name}
        </p>
        <p className="text-xs text-slate-600">
          {lead.phone} • {lead.productName || 'General enquiry'} (Qty: {lead.quantity})
        </p>
      </div>
      <Badge variant={isOverdue ? 'danger' : 'primary'} className="shrink-0">
        {formatDate(lead.followUpDate)}
      </Badge>
    </button>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads CRM"
        subtitle="Track bulk order enquiries, schedule follow-ups, and log customer notes."
      />

      {/* Today's follow-ups */}
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-primary-700" />
          <h2 className="text-base font-semibold text-slate-900">Today&apos;s follow-ups</h2>
        </div>

        {todayQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : todayQuery.isError ? (
          <div className="flex items-center justify-between gap-3 text-sm text-red-600">
            <span>{todayQuery.error?.message || 'Failed to load follow-ups.'}</span>
            <Button variant="secondary" size="sm" onClick={() => todayQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : !hasFollowUps ? (
          <p className="text-sm text-slate-500">No follow-ups due today</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Due today ({todayLeads.length})
              </h3>
              {todayLeads.length === 0 ? (
                <p className="text-xs text-slate-500">None due today</p>
              ) : (
                <div className="space-y-2">
                  {todayLeads.map((lead) => renderFollowUpItem(lead, false))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-red-700">
                Overdue ({overdueLeads.length})
              </h3>
              {overdueLeads.length === 0 ? (
                <p className="text-xs text-slate-500">No overdue follow-ups</p>
              ) : (
                <div className="space-y-2">
                  {overdueLeads.map((lead) => renderFollowUpItem(lead, true))}
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Filters */}
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Lead status filter">
          {LEAD_STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key || 'ALL'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={cn(
                  'min-h-[36px] rounded-lg px-3 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            aria-label="Search leads"
            placeholder="Search by name, phone, or email..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            className="pl-9"
          />
        </div>
      </Card>

      {/* Leads list */}
      {leadsQuery.isLoading ? (
        <Card className="space-y-3 p-4" aria-label="Loading leads">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-14 w-full" />
          ))}
        </Card>
      ) : leadsQuery.isError ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-red-600">
            {leadsQuery.error?.message || 'Failed to load leads.'}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => leadsQuery.refetch()}>
            Try again
          </Button>
        </Card>
      ) : leads.length === 0 ? (
        <EmptyState
          title="No leads found"
          message="Try clearing your filters or check back later for new bulk enquiries."
          actionLabel={searchInput || statusFilter ? 'Clear filters' : undefined}
          onAction={
            searchInput || statusFilter
              ? () => {
                  setSearchInput('');
                  setStatusFilter('');
                  setPage(1);
                }
              : undefined
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block">
            <Table>
              <thead className="border-b border-borderWarm bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Lead</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Product &amp; Qty</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Follow-up</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Quick action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderWarm">
                {leads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => setSelectedLeadId(lead.id)}
                    className="cursor-pointer transition-colors hover:bg-primary-50/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{lead.name}</p>
                      <p className="text-xs text-slate-500">{lead.email}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{lead.phone}</td>
                    <td className="px-4 py-3 text-slate-700">
                      <p className="font-medium">{lead.productName || 'General enquiry'}</p>
                      <p className="text-xs text-slate-500">Qty: {lead.quantity}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={lead.status} type="lead" />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {lead.followUpDate ? formatDate(lead.followUpDate) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDate(lead.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {lead.status === 'NEW' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={
                            updateLeadMutation.isPending &&
                            updateLeadMutation.variables?.id === lead.id
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLeadMutation.mutate({
                              id: lead.id,
                              payload: { status: 'CONTACTED' },
                            });
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark contacted
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>

          {/* Mobile stacked cards */}
          <div className="space-y-3 md:hidden">
            {leads.map((lead) => (
              <Card
                key={lead.id}
                onClick={() => setSelectedLeadId(lead.id)}
                className="cursor-pointer space-y-2 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{lead.name}</p>
                    <p className="text-xs text-slate-600">{lead.phone}</p>
                  </div>
                  <StatusBadge status={lead.status} type="lead" />
                </div>
                <p className="text-sm text-slate-700">
                  {lead.productName || 'General enquiry'} • Qty: {lead.quantity}
                </p>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Follow-up: {lead.followUpDate ? formatDate(lead.followUpDate) : '—'}</span>
                  <span>Created: {formatDate(lead.createdAt)}</span>
                </div>
                {lead.status === 'NEW' && (
                  <div className="pt-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      disabled={
                        updateLeadMutation.isPending &&
                        updateLeadMutation.variables?.id === lead.id
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLeadMutation.mutate({
                          id: lead.id,
                          payload: { status: 'CONTACTED' },
                        });
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark contacted
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>

          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </>
      )}

      <LeadDetailDrawer
        open={Boolean(selectedLeadId)}
        onClose={() => setSelectedLeadId(null)}
        lead={activeLead}
        notes={activeNotes}
        isLoading={leadDetailQuery.isLoading}
        onUpdateLead={(id, payload) => updateLeadMutation.mutate({ id, payload })}
        isUpdatingLead={updateLeadMutation.isPending}
        onAddNote={(id, text) => addNoteMutation.mutateAsync({ id, text })}
        isAddingNote={addNoteMutation.isPending}
      />
    </div>
  );
}

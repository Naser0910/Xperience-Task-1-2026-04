import { useState, useEffect, useCallback } from 'react';
import { getDashboard, closeEvent, cancelEvent } from '../services/bulkSendApi';
import type { DashboardResponse, RsvpStatus } from '../types';

interface Props {
  eventId: number;
  hostToken: string;
}

const STATUS_LABEL: Record<RsvpStatus, string> = {
  PENDING: 'Pending',
  YES: 'Going',
  NO: 'Not Going',
  MAYBE: 'Maybe',
  WAITLISTED: 'Waitlisted',
};

const STATUS_CLASS: Record<RsvpStatus, string> = {
  PENDING: 'bg-gray-100 text-gray-600',
  YES: 'bg-green-100 text-green-700',
  NO: 'bg-red-100 text-red-700',
  MAYBE: 'bg-yellow-100 text-yellow-700',
  WAITLISTED: 'bg-orange-100 text-orange-700',
};

export function ResultsTable({ eventId, hostToken }: Props) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await getDashboard(eventId, hostToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [eventId, hostToken]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleClose() {
    if (!window.confirm('Close the event to further responses?')) return;
    setActionError(null);
    try {
      await closeEvent(eventId, hostToken);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to close event');
    }
  }

  async function handleCancel() {
    if (!window.confirm('Cancel this event? This cannot be undone.')) return;
    setActionError(null);
    try {
      await cancelEvent(eventId, hostToken);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to cancel event');
    }
  }

  if (loading) {
    return <p className="text-center text-gray-500 py-16">Loading dashboard…</p>;
  }

  if (error) {
    return (
      <div className="text-center py-16">
        <p className="text-red-600 mb-3">{error}</p>
        <button onClick={load} className="text-indigo-600 underline text-sm">
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { title, startsAt, location, status, maxCapacity, counts, invitations } = data;

  const statusColors: Record<string, string> = {
    OPEN: 'bg-green-100 text-green-700',
    CLOSED: 'bg-gray-100 text-gray-600',
    CANCELLED: 'bg-red-100 text-red-700',
  };

  return (
    <div>
      <div className="flex items-start justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
          <p className="text-sm text-gray-500 mt-1">
            {new Date(startsAt).toLocaleString()} · {location}
          </p>
          {maxCapacity != null && (
            <p className="text-sm text-gray-500">Capacity: {maxCapacity}</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-4">
          <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${statusColors[status]}`}>
            {status}
          </span>
          <button
            onClick={load}
            className="text-xs border border-gray-200 rounded-lg px-3 py-1 text-gray-500 hover:text-indigo-600 transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      {actionError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-5 gap-3 mb-6">
        {(
          [
            ['Going', counts.yes, 'bg-green-50 text-green-700'],
            ['Maybe', counts.maybe, 'bg-yellow-50 text-yellow-700'],
            ['Not Going', counts.no, 'bg-red-50 text-red-700'],
            ['Waitlisted', counts.waitlisted, 'bg-orange-50 text-orange-700'],
            ['Pending', counts.pending, 'bg-gray-50 text-gray-600'],
          ] as [string, number, string][]
        ).map(([label, count, cls]) => (
          <div key={label} className={`rounded-xl p-3 text-center ${cls}`}>
            <div className="text-2xl font-bold">{count}</div>
            <div className="text-xs mt-0.5">{label}</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="px-4 py-3 text-left font-medium text-gray-600">Email</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Status</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Responded</th>
            </tr>
          </thead>
          <tbody>
            {invitations.map(inv => (
              <tr key={inv.invitationId} className="border-b border-gray-100 last:border-0">
                <td className="px-4 py-3 text-gray-800">{inv.email}</td>
                <td className="px-4 py-3">
                  <span
                    className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_CLASS[inv.status]}`}
                  >
                    {STATUS_LABEL[inv.status]}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-500">
                  {inv.respondedAt ? new Date(inv.respondedAt).toLocaleString() : '—'}
                </td>
              </tr>
            ))}
            {invitations.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-gray-400">
                  No invitations yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {status === 'OPEN' && (
        <div className="mt-6 flex gap-3">
          <button
            onClick={handleClose}
            className="px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors"
          >
            Close to responses
          </button>
          <button
            onClick={handleCancel}
            className="px-4 py-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg text-sm font-medium transition-colors"
          >
            Cancel event
          </button>
        </div>
      )}
    </div>
  );
}

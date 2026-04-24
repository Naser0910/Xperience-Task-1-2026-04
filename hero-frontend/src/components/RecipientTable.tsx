import { useState } from 'react';
import { inviteRecipients } from '../services/bulkSendApi';
import type { InviteResponse } from '../types';

interface Props {
  eventId: number;
  hostToken: string;
  emails: string[];
  onInvitesSent: (result: InviteResponse) => void;
  onClearEmails: () => void;
}

export function RecipientTable({ eventId, hostToken, emails, onInvitesSent, onClearEmails }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSend() {
    setError(null);
    setLoading(true);
    try {
      const result = await inviteRecipients(eventId, { hostToken, emails });
      onInvitesSent(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invitations');
    } finally {
      setLoading(false);
    }
  }

  if (emails.length === 0) {
    return (
      <p className="text-gray-400 text-sm text-center py-8">
        No emails added yet. Upload a file or paste emails above.
      </p>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-gray-700">
          {emails.length} recipient{emails.length !== 1 ? 's' : ''}
        </span>
        <button
          onClick={onClearEmails}
          className="text-xs text-gray-500 hover:text-red-600 underline"
        >
          Clear all
        </button>
      </div>
      {error && (
        <div className="mb-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {error}
        </div>
      )}
      <div className="max-h-52 overflow-y-auto border border-gray-200 rounded-lg mb-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="px-3 py-2 text-left text-gray-500 font-medium w-10">#</th>
              <th className="px-3 py-2 text-left text-gray-500 font-medium">Email</th>
            </tr>
          </thead>
          <tbody>
            {emails.map((email, i) => (
              <tr key={email} className="border-b border-gray-100 last:border-0">
                <td className="px-3 py-2 text-gray-400">{i + 1}</td>
                <td className="px-3 py-2 text-gray-800">{email}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        onClick={handleSend}
        disabled={loading}
        className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium rounded-lg py-2.5 text-sm transition-colors"
      >
        {loading
          ? 'Sending invitations…'
          : `Send ${emails.length} invitation${emails.length !== 1 ? 's' : ''}`}
      </button>
    </div>
  );
}

import { useState, useEffect } from 'react';
import { MessageComposer } from './components/MessageComposer';
import { FileUpload } from './components/FileUpload';
import { RecipientTable } from './components/RecipientTable';
import { ResultsTable } from './components/ResultsTable';
import { getInvitation, submitRsvp } from './services/bulkSendApi';
import type {
  CreateEventResponse,
  InviteItemResponse,
  InviteResponse,
  InvitationStatusResponse,
  RsvpStatus,
} from './types';
import './App.css';

type HostView = 'create' | 'invite' | 'dashboard';

function RsvpPage({ token }: { token: string }) {
  const [inv, setInv] = useState<InvitationStatusResponse | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [finalStatus, setFinalStatus] = useState<RsvpStatus | null>(null);

  useEffect(() => {
    getInvitation(token)
      .then(setInv)
      .catch(err => setFetchError(err instanceof Error ? err.message : 'Invitation not found'));
  }, [token]);

  async function handleRsvp(status: 'YES' | 'NO' | 'MAYBE') {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await submitRsvp(token, { status });
      setFinalStatus(res.status);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit RSVP');
    } finally {
      setSubmitting(false);
    }
  }

  if (!inv && !fetchError) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-500">Loading invitation…</p>
      </div>
    );
  }

  if (fetchError || !inv) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 font-medium">{fetchError ?? 'Invitation not found.'}</p>
          <p className="text-gray-500 text-sm mt-2">This link may be invalid or expired.</p>
        </div>
      </div>
    );
  }

  const locked =
    inv.eventStatus !== 'OPEN' || new Date() >= new Date(inv.eventStartsAt);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 max-w-md w-full p-8">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">{inv.eventTitle}</h1>
          {inv.eventDescription && (
            <p className="text-gray-500 mt-2 text-sm">{inv.eventDescription}</p>
          )}
          <div className="mt-4 space-y-1 text-sm text-gray-500">
            <p>📅 {new Date(inv.eventStartsAt).toLocaleString()}</p>
            <p>📍 {inv.eventLocation}</p>
          </div>
        </div>

        {finalStatus != null ? (
          <div className="text-center py-2">
            <div className="text-5xl mb-4">
              {finalStatus === 'YES'
                ? '🎉'
                : finalStatus === 'NO'
                ? '😔'
                : finalStatus === 'MAYBE'
                ? '🤔'
                : '⏳'}
            </div>
            <p className="font-semibold text-gray-800 text-lg">
              {finalStatus === 'YES' && "You're going!"}
              {finalStatus === 'NO' && "You've declined."}
              {finalStatus === 'MAYBE' && "You've responded Maybe."}
              {finalStatus === 'WAITLISTED' && "You're on the waitlist."}
            </p>
            <p className="text-sm text-gray-400 mt-2">
              Visit this link again to update your response.
            </p>
          </div>
        ) : locked ? (
          <div className="text-center py-2">
            <p className="font-medium text-gray-600">
              {inv.eventStatus === 'CANCELLED'
                ? '❌ This event has been cancelled.'
                : inv.eventStatus === 'CLOSED'
                ? '🔒 This event is closed to responses.'
                : '🔒 RSVPs are locked — the event has started.'}
            </p>
            {inv.status !== 'PENDING' && (
              <p className="text-sm text-gray-500 mt-3">
                Your response: <strong>{inv.status}</strong>
              </p>
            )}
          </div>
        ) : (
          <div>
            {inv.status !== 'PENDING' && (
              <p className="text-sm text-gray-500 text-center mb-4">
                Current response: <strong>{inv.status}</strong>
              </p>
            )}
            {submitError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
                {submitError}
              </div>
            )}
            <p className="text-sm font-medium text-gray-700 text-center mb-3">Will you attend?</p>
            <div className="grid grid-cols-3 gap-3">
              <button
                disabled={submitting}
                onClick={() => handleRsvp('YES')}
                className="py-3 rounded-xl bg-green-50 hover:bg-green-100 text-green-700 font-semibold text-sm transition-colors disabled:opacity-50"
              >
                ✅ Yes
              </button>
              <button
                disabled={submitting}
                onClick={() => handleRsvp('MAYBE')}
                className="py-3 rounded-xl bg-yellow-50 hover:bg-yellow-100 text-yellow-700 font-semibold text-sm transition-colors disabled:opacity-50"
              >
                🤔 Maybe
              </button>
              <button
                disabled={submitting}
                onClick={() => handleRsvp('NO')}
                className="py-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-sm transition-colors disabled:opacity-50"
              >
                ❌ No
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function HostApp() {
  const [view, setView] = useState<HostView>('create');
  const [event, setEvent] = useState<CreateEventResponse | null>(null);
  const [emails, setEmails] = useState<string[]>([]);
  const [sentInvitations, setSentInvitations] = useState<InviteItemResponse[]>([]);

  function handleEventCreated(result: CreateEventResponse) {
    setEvent(result);
    setView('invite');
  }

  function handleInvitesSent(result: InviteResponse) {
    setSentInvitations(prev => [...prev, ...result.invitations]);
    setView('dashboard');
  }

  const steps: { key: HostView; label: string; enabled: boolean }[] = [
    { key: 'create', label: '1. Create Event', enabled: true },
    { key: 'invite', label: '2. Invite People', enabled: event != null },
    { key: 'dashboard', label: '3. Dashboard', enabled: event != null },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <h1 className="text-lg font-bold text-indigo-600">Event RSVP Manager</h1>
          {event && (
            <nav className="flex gap-1">
              {steps.map(step => (
                <button
                  key={step.key}
                  onClick={() => step.enabled && setView(step.key)}
                  disabled={!step.enabled}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    view === step.key
                      ? 'bg-indigo-100 text-indigo-700'
                      : step.enabled
                      ? 'text-gray-500 hover:text-gray-700 hover:bg-gray-100'
                      : 'text-gray-300 cursor-not-allowed'
                  }`}
                >
                  {step.label}
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10">
        {view === 'create' && <MessageComposer onEventCreated={handleEventCreated} />}

        {view === 'invite' && event && (
          <div className="max-w-lg mx-auto">
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Invite People</h2>
            <p className="text-sm text-gray-500 mb-6">
              Event ID:{' '}
              <code className="bg-gray-100 px-1 rounded">{event.eventId}</code>
            </p>
            <div className="mb-6">
              <FileUpload
                onEmailsParsed={parsed =>
                  setEmails(prev => [...new Set([...prev, ...parsed])])
                }
              />
            </div>
            <RecipientTable
              eventId={event.eventId}
              hostToken={event.hostToken}
              emails={emails}
              onInvitesSent={handleInvitesSent}
              onClearEmails={() => setEmails([])}
            />
            <div className="mt-4 text-center">
              <button
                onClick={() => setView('dashboard')}
                className="text-sm text-indigo-600 hover:underline"
              >
                Skip to dashboard →
              </button>
            </div>
          </div>
        )}

        {view === 'dashboard' && event && (
          <>
            <ResultsTable eventId={event.eventId} hostToken={event.hostToken} />
            {sentInvitations.length > 0 && (
              <div className="mt-8">
                <details className="border border-gray-200 rounded-xl">
                  <summary className="px-4 py-3 text-sm font-medium text-gray-700 cursor-pointer select-none">
                    Invitation links ({sentInvitations.length})
                  </summary>
                  <div className="px-4 pb-4">
                    <p className="text-xs text-gray-400 mb-3">
                      Share each link with the corresponding invitee.
                    </p>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {sentInvitations.map(inv => (
                        <div key={inv.invitationId} className="flex items-center gap-2 text-xs">
                          <span className="text-gray-600 w-40 truncate shrink-0">{inv.email}</span>
                          <input
                            readOnly
                            value={`${window.location.origin}/?token=${inv.token}`}
                            className="flex-1 border border-gray-200 rounded px-2 py-1 text-gray-500 bg-gray-50"
                            onFocus={e => e.target.select()}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  const token = new URLSearchParams(window.location.search).get('token');
  return token ? <RsvpPage token={token} /> : <HostApp />;
}

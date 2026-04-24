import type {
  CreateEventRequest,
  CreateEventResponse,
  InviteRequest,
  InviteResponse,
  RsvpRequest,
  RsvpResponse,
  DashboardResponse,
  EventStatusResponse,
  InvitationStatusResponse,
} from '../types';

const BASE = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.text();
      if (body) message = body;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export function createEvent(data: CreateEventRequest): Promise<CreateEventResponse> {
  return request('/events', { method: 'POST', body: JSON.stringify(data) });
}

export function inviteRecipients(eventId: number, data: InviteRequest): Promise<InviteResponse> {
  return request(`/events/${eventId}/invitations`, { method: 'POST', body: JSON.stringify(data) });
}

export function getInvitation(token: string): Promise<InvitationStatusResponse> {
  return request(`/invitations/${token}`);
}

export function submitRsvp(token: string, data: RsvpRequest): Promise<RsvpResponse> {
  return request(`/invitations/${token}/rsvp`, { method: 'POST', body: JSON.stringify(data) });
}

export function getDashboard(eventId: number, hostToken: string): Promise<DashboardResponse> {
  return request(`/events/${eventId}/dashboard?hostToken=${encodeURIComponent(hostToken)}`);
}

export function closeEvent(eventId: number, hostToken: string): Promise<EventStatusResponse> {
  return request(`/events/${eventId}/close`, {
    method: 'POST',
    body: JSON.stringify({ hostToken }),
  });
}

export function cancelEvent(eventId: number, hostToken: string): Promise<EventStatusResponse> {
  return request(`/events/${eventId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ hostToken }),
  });
}

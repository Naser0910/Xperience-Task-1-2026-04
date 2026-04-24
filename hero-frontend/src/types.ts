export type EventStatus = 'OPEN' | 'CLOSED' | 'CANCELLED';
export type RsvpStatus = 'PENDING' | 'YES' | 'NO' | 'MAYBE' | 'WAITLISTED';

export interface CreateEventRequest {
  title: string;
  description?: string;
  startsAt: string;
  location: string;
  maxCapacity?: number;
}

export interface CreateEventResponse {
  eventId: number;
  hostToken: string;
  status: EventStatus;
}

export interface InviteRequest {
  hostToken: string;
  emails: string[];
}

export interface InviteItemResponse {
  invitationId: number;
  email: string;
  token: string;
  status: RsvpStatus;
}

export interface InviteResponse {
  eventId: number;
  created: number;
  invitations: InviteItemResponse[];
}

export interface RsvpRequest {
  status: 'YES' | 'NO' | 'MAYBE';
}

export interface RsvpResponse {
  invitationId: number;
  token: string;
  previousStatus: RsvpStatus;
  status: RsvpStatus;
}

export interface DashboardCounts {
  pending: number;
  yes: number;
  no: number;
  maybe: number;
  waitlisted: number;
}

export interface InvitationItemResponse {
  invitationId: number;
  email: string;
  status: RsvpStatus;
  respondedAt: string | null;
  waitlistedAt: string | null;
}

export interface DashboardResponse {
  eventId: number;
  title: string;
  description: string | null;
  startsAt: string;
  location: string;
  status: EventStatus;
  maxCapacity: number | null;
  counts: DashboardCounts;
  invitations: InvitationItemResponse[];
}

export interface EventStatusResponse {
  eventId: number;
  status: EventStatus;
}

export interface InvitationStatusResponse {
  invitationId: number;
  token: string;
  email: string;
  status: RsvpStatus;
  respondedAt: string | null;
  eventId: number;
  eventTitle: string;
  eventDescription: string | null;
  eventStartsAt: string;
  eventLocation: string;
  eventStatus: EventStatus;
}

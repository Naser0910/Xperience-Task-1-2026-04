package com.xperience.hero.controller;

import com.xperience.hero.domain.Event;
import com.xperience.hero.domain.EventStatus;
import com.xperience.hero.domain.Invitation;
import com.xperience.hero.domain.RsvpStatus;
import com.xperience.hero.repository.EventRepository;
import com.xperience.hero.repository.InvitationRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class EventController {

    private final EventRepository eventRepository;
    private final InvitationRepository invitationRepository;

    public EventController(EventRepository eventRepository, InvitationRepository invitationRepository) {
        this.eventRepository = eventRepository;
        this.invitationRepository = invitationRepository;
    }

    @PostMapping("/events")
    @ResponseStatus(HttpStatus.CREATED)
    public CreateEventResponse createEvent(@RequestBody CreateEventRequest request) {
        if (isBlank(request.title()) || request.startsAt() == null || isBlank(request.location())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "title, startsAt and location are required");
        }

        if (request.maxCapacity() != null && request.maxCapacity() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "maxCapacity must be greater than 0");
        }

        Event event = new Event();
        event.setTitle(request.title().trim());
        event.setDescription(trimToNull(request.description()));
        event.setStartsAt(request.startsAt());
        event.setLocation(request.location().trim());
        event.setMaxCapacity(request.maxCapacity());
        event.setStatus(EventStatus.OPEN);
        event.setHostToken(generateToken());

        Event saved = eventRepository.save(event);
        return new CreateEventResponse(saved.getId(), saved.getHostToken(), saved.getStatus());
    }

    @PostMapping("/events/{eventId}/invitations")
    @ResponseStatus(HttpStatus.CREATED)
    public InviteResponse invite(@PathVariable Long eventId, @RequestBody InviteRequest request) {
        if (isBlank(request.hostToken())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "hostToken is required");
        }

        Event event = eventRepository.findById(eventId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "event not found"));

        validateHostToken(event, request.hostToken());

        if (event.getStatus() != EventStatus.OPEN) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "event is not open for invitations");
        }

        if (request.emails() == null || request.emails().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "emails are required");
        }

        LinkedHashSet<String> uniqueEmails = new LinkedHashSet<>();
        for (String email : request.emails()) {
            if (!isBlank(email)) {
                uniqueEmails.add(email.trim().toLowerCase());
            }
        }

        if (uniqueEmails.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "no valid email values provided");
        }

        List<Invitation> created = new ArrayList<>();
        for (String email : uniqueEmails) {
            Invitation invitation = new Invitation();
            invitation.setEvent(event);
            invitation.setInviteeEmail(email);
            invitation.setToken(generateToken());
            invitation.setRsvpStatus(RsvpStatus.PENDING);
            created.add(invitation);
        }

        List<Invitation> saved = invitationRepository.saveAll(created);
        List<InviteItemResponse> items = saved.stream()
                .map(i -> new InviteItemResponse(i.getId(), i.getInviteeEmail(), i.getToken(), i.getRsvpStatus()))
                .toList();

        return new InviteResponse(eventId, items.size(), items);
    }

    @PostMapping("/invitations/{token}/rsvp")
    @Transactional
    public RsvpResponse rsvp(@PathVariable String token, @RequestBody RsvpRequest request) {
        if (request.status() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "status is required");
        }

        if (request.status() == RsvpStatus.PENDING || request.status() == RsvpStatus.WAITLISTED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "status must be YES, NO, or MAYBE");
        }

        Invitation invitation = invitationRepository.findByToken(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "invitation not found"));

        Event event = eventRepository.findByIdForUpdate(invitation.getEvent().getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "event not found"));

        ensureEventAcceptsResponses(event);

        RsvpStatus previousStatus = invitation.getRsvpStatus();
        RsvpStatus finalStatus = resolveRsvpStatus(event, invitation, request.status());

        invitation.setRsvpStatus(finalStatus);
        invitation.setRespondedAt(LocalDateTime.now());
        if (finalStatus != RsvpStatus.WAITLISTED) {
            invitation.setWaitlistedAt(null);
        } else if (invitation.getWaitlistedAt() == null) {
            invitation.setWaitlistedAt(LocalDateTime.now());
        }

        invitationRepository.save(invitation);

        maybePromoteWaitlisted(event, previousStatus, finalStatus);

        return new RsvpResponse(invitation.getId(), invitation.getToken(), previousStatus, finalStatus);
    }

    @PostMapping("/events/{eventId}/close")
    @Transactional
    public EventStatusResponse closeEvent(@PathVariable Long eventId, @RequestBody HostActionRequest request) {
        Event event = eventRepository.findByIdForUpdate(eventId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "event not found"));

        validateHostToken(event, request.hostToken());

        if (event.getStatus() == EventStatus.CANCELLED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "event is already cancelled");
        }

        event.setStatus(EventStatus.CLOSED);
        eventRepository.save(event);

        return new EventStatusResponse(event.getId(), event.getStatus());
    }

    @PostMapping("/events/{eventId}/cancel")
    @Transactional
    public EventStatusResponse cancelEvent(@PathVariable Long eventId, @RequestBody HostActionRequest request) {
        Event event = eventRepository.findByIdForUpdate(eventId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "event not found"));

        validateHostToken(event, request.hostToken());

        event.setStatus(EventStatus.CANCELLED);
        eventRepository.save(event);

        return new EventStatusResponse(event.getId(), event.getStatus());
    }

    @GetMapping("/invitations/{token}")
    public InvitationStatusResponse getInvitation(@PathVariable String token) {
        Invitation invitation = invitationRepository.findByToken(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "invitation not found"));

        Event event = eventRepository.findById(invitation.getEvent().getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "event not found"));

        return new InvitationStatusResponse(
                invitation.getId(),
                invitation.getToken(),
                invitation.getInviteeEmail(),
                invitation.getRsvpStatus(),
                invitation.getRespondedAt(),
                event.getId(),
                event.getTitle(),
                event.getDescription(),
                event.getStartsAt(),
                event.getLocation(),
                event.getStatus()
        );
    }

    @GetMapping("/events/{eventId}/dashboard")
    public DashboardResponse dashboard(@PathVariable Long eventId, @RequestParam("hostToken") String hostToken) {
        Event event = eventRepository.findById(eventId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "event not found"));

        validateHostToken(event, hostToken);

        long pending = invitationRepository.countByEventIdAndRsvpStatus(eventId, RsvpStatus.PENDING);
        long yes = invitationRepository.countByEventIdAndRsvpStatus(eventId, RsvpStatus.YES);
        long no = invitationRepository.countByEventIdAndRsvpStatus(eventId, RsvpStatus.NO);
        long maybe = invitationRepository.countByEventIdAndRsvpStatus(eventId, RsvpStatus.MAYBE);
        long waitlisted = invitationRepository.countByEventIdAndRsvpStatus(eventId, RsvpStatus.WAITLISTED);

        List<InvitationItemResponse> invitations = invitationRepository.findByEventId(eventId).stream()
                .map(i -> new InvitationItemResponse(i.getId(), i.getInviteeEmail(), i.getRsvpStatus(), i.getRespondedAt(), i.getWaitlistedAt()))
                .toList();

        return new DashboardResponse(
                event.getId(),
                event.getTitle(),
                event.getDescription(),
                event.getStartsAt(),
                event.getLocation(),
                event.getStatus(),
                event.getMaxCapacity(),
                new DashboardCounts(pending, yes, no, maybe, waitlisted),
                invitations
        );
    }

    private void maybePromoteWaitlisted(Event event, RsvpStatus previousStatus, RsvpStatus finalStatus) {
        if (previousStatus != RsvpStatus.YES || finalStatus == RsvpStatus.YES) {
            return;
        }

        Integer maxCapacity = event.getMaxCapacity();
        if (maxCapacity == null || maxCapacity <= 0) {
            return;
        }

        long confirmed = invitationRepository.countByEventIdAndRsvpStatus(event.getId(), RsvpStatus.YES);
        if (confirmed >= maxCapacity) {
            return;
        }

        List<Invitation> waitlisted = invitationRepository.findByEventIdAndRsvpStatusOrderByWaitlistedAtAsc(
                event.getId(),
                RsvpStatus.WAITLISTED,
                PageRequest.of(0, 1)
        );

        if (waitlisted.isEmpty()) {
            return;
        }

        Invitation promoted = waitlisted.get(0);
        promoted.setRsvpStatus(RsvpStatus.YES);
        promoted.setRespondedAt(LocalDateTime.now());
        promoted.setWaitlistedAt(null);
        invitationRepository.save(promoted);
    }

    private RsvpStatus resolveRsvpStatus(Event event, Invitation invitation, RsvpStatus requestedStatus) {
        if (requestedStatus != RsvpStatus.YES) {
            return requestedStatus;
        }

        Integer maxCapacity = event.getMaxCapacity();
        if (maxCapacity == null || maxCapacity <= 0) {
            return RsvpStatus.YES;
        }

        long confirmedCount = invitationRepository.countByEventIdAndRsvpStatus(event.getId(), RsvpStatus.YES);
        if (invitation.getRsvpStatus() == RsvpStatus.YES) {
            confirmedCount -= 1;
        }

        if (confirmedCount >= maxCapacity) {
            return RsvpStatus.WAITLISTED;
        }

        return RsvpStatus.YES;
    }

    private void ensureEventAcceptsResponses(Event event) {
        if (event.getStatus() != EventStatus.OPEN) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "event is not open for responses");
        }

        if (!LocalDateTime.now().isBefore(event.getStartsAt())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "rsvp is locked after event start time");
        }
    }

    private void validateHostToken(Event event, String hostToken) {
        if (isBlank(hostToken) || !event.getHostToken().equals(hostToken)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "invalid host token");
        }
    }

    private String generateToken() {
        return UUID.randomUUID().toString().replace("-", "");
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }

    private String trimToNull(String value) {
        if (isBlank(value)) {
            return null;
        }
        return value.trim();
    }

    public record CreateEventRequest(
            String title,
            String description,
            LocalDateTime startsAt,
            String location,
            Integer maxCapacity
    ) {
    }

    public record CreateEventResponse(
            Long eventId,
            String hostToken,
            EventStatus status
    ) {
    }

    public record InviteRequest(
            String hostToken,
            List<String> emails
    ) {
    }

    public record InviteResponse(
            Long eventId,
            int created,
            List<InviteItemResponse> invitations
    ) {
    }

    public record InviteItemResponse(
            Long invitationId,
            String email,
            String token,
            RsvpStatus status
    ) {
    }

    public record RsvpRequest(
            RsvpStatus status
    ) {
    }

    public record RsvpResponse(
            Long invitationId,
            String token,
            RsvpStatus previousStatus,
            RsvpStatus status
    ) {
    }

    public record HostActionRequest(
            String hostToken
    ) {
    }

    public record EventStatusResponse(
            Long eventId,
            EventStatus status
    ) {
    }

    public record DashboardResponse(
            Long eventId,
            String title,
            String description,
            LocalDateTime startsAt,
            String location,
            EventStatus status,
            Integer maxCapacity,
            DashboardCounts counts,
            List<InvitationItemResponse> invitations
    ) {
    }

    public record DashboardCounts(
            long pending,
            long yes,
            long no,
            long maybe,
            long waitlisted
    ) {
    }

    public record InvitationItemResponse(
            Long invitationId,
            String email,
            RsvpStatus status,
            LocalDateTime respondedAt,
            LocalDateTime waitlistedAt
    ) {
    }

    public record InvitationStatusResponse(
            Long invitationId,
            String token,
            String email,
            RsvpStatus status,
            LocalDateTime respondedAt,
            Long eventId,
            String eventTitle,
            String eventDescription,
            LocalDateTime eventStartsAt,
            String eventLocation,
            EventStatus eventStatus
    ) {
    }
}

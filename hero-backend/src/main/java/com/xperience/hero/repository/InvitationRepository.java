package com.xperience.hero.repository;

import com.xperience.hero.domain.Invitation;
import com.xperience.hero.domain.RsvpStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface InvitationRepository extends JpaRepository<Invitation, Long> {

    Optional<Invitation> findByToken(String token);

    List<Invitation> findByEventId(Long eventId);

    long countByEventIdAndRsvpStatus(Long eventId, RsvpStatus rsvpStatus);

    List<Invitation> findByEventIdAndRsvpStatusOrderByWaitlistedAtAsc(Long eventId, RsvpStatus rsvpStatus, Pageable pageable);
}

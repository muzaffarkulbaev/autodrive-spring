package uz.autodrive.model.entity;

import java.time.Instant;
import java.util.UUID;
import uz.autodrive.model.base.BaseEntity;

/** Типизированная модель клиента, прочитанного из базы данных. */
public record Client(UUID id, String fullName, String phone, String email, String passport,
                     String taxId, Instant createdAt, Instant updatedAt) implements BaseEntity {}

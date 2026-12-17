package uz.autodrive.model.dto.responses;

import java.util.UUID;

/** Публичные данные пользователя без хеша пароля и служебных полей. */
public record UserResponse(UUID id, String login, String fullName, String role, boolean active) {}

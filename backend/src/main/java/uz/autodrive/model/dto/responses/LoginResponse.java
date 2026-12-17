package uz.autodrive.model.dto.responses;

/** Ответ входа с токеном, сроком его действия и данными пользователя. */
public record LoginResponse(String accessToken, String expiresAt, UserResponse user) {}

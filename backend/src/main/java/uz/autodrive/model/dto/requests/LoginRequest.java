package uz.autodrive.model.dto.requests;

/** Входные учётные данные для создания пользовательской сессии. */
public record LoginRequest(String login, String password) {}

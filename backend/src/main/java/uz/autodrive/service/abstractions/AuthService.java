package uz.autodrive.service.abstractions;

import uz.autodrive.model.dto.responses.LoginResponse;
import uz.autodrive.model.dto.responses.UserResponse;
import uz.autodrive.security.Actor;

/** Контракт работы с паролями и пользовательскими сессиями. */
public interface AuthService {
    /** Хеширует пароль перед сохранением пользователя. */
    String encodePassword(String value);

    /** Проверяет учётные данные и создаёт новую сессию. */
    LoginResponse login(String login, String password);

    /** Проверяет токен и возвращает контекст пользователя. */
    Actor authenticate(String token);

    /** Отзывает текущую сессию. */
    void logout(Actor actor);

    /** Возвращает публичные данные пользователя. */
    UserResponse currentUser(Actor actor);
}
